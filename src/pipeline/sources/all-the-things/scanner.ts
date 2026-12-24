// Reads the data files of AllTheThings, which are Lua code that describes the game with nested calls: `n(1234, { ... })` is a
// creature, `o(...)` an object, `i(...)` an item, and `inst(...)` a dungeon. The code isn't run. The reader follows the
// nesting, and notes which creature or object each item sits under, and the map and the instance around it.
import { type Token, isComment, isLongText, isName, parseNumber, splitTokens } from './tokens.ts';

/** A call that the reader is inside of, with what its arguments said so far. */
interface CallFrame {
  readonly kind: 'call';
  /** The name of the function, or null for plain parentheses. */
  readonly callee: string | null;
  readonly line: number;
  /** Its first argument, when that is a number. */
  id: number | null;
  /** The position of the argument that the reader is at. */
  argument: number;
  /** The name in the comment behind the line where it starts. */
  label: string | null;
  mapId: number | null;
  /** The creature of a header that stands for one. */
  creatureId: number | null;
  /** The creatures that share what is inside. */
  readonly creatureIds: number[];
  /** The map of each place of a creature. */
  readonly placeMapIds: number[];
  isCost: boolean;
  isNeverMade: boolean;
  isHidden: boolean;
}

/** A table that the reader is inside of. */
interface TableFrame {
  readonly kind: 'table';
  readonly key: string | null;
  readonly parentKey: string | null;
  readonly numbers: number[];
  readonly mapIds: number[];
}

type Frame = CallFrame | TableFrame;

/** What the reader gives to its caller, as it leaves a call. */
interface FoundCreature {
  readonly mobId: number;
  readonly name: string | null;
  readonly instance: string | null;
  readonly placeMapIds: readonly number[];
  /** The map around it, for a creature without places. */
  readonly mapId: number | null;
}

/** What a file says about an item: who gives it, or that nobody ever did. */
interface FoundItem {
  readonly itemId: number;
  readonly isNeverMade: boolean;
  readonly creatureIds: readonly number[];
  readonly objectIds: readonly number[];
}

/** Takes what is found, in the order of the file. */
interface FindingSink {
  readonly addCreature: (creature: FoundCreature) => void;
  readonly addItem: (item: FoundItem) => void;
}

/** A file to read. */
interface ScanInput {
  readonly text: string;
  /** The ID of each map by its name in the files, such as `SILITHUS`. */
  readonly mapIds: ReadonlyMap<string, number>;
  /** Whether the file is about things that were never put into the game. */
  readonly isNeverMade: boolean;
}

/** The items inside these calls aren't drops, but rewards, reagents, and the like. */
const NOT_DROPS: ReadonlySet<string> = new Set([
  'q',
  'ach',
  'crit',
  'objective',
  'fp',
  'title',
  'r',
  'recipe',
  'spell',
  'mount',
  'hqt',
  'tur',
  'currency',
  'faction',
  'pvprank',
  'exploration',
  'visit_exploration',
  'CRAFTSMANS_WRIT_QUEST',
]);
const HIDDEN_ROOT = /HiddenQuestTriggers|HiddenAchievementTriggers|HiddenCurrencyTriggers|Uncollectible/;

const isCall = (frame: Frame): frame is CallFrame => frame.kind === 'call';

/** Where the reader is. */
interface Position {
  readonly frames: Frame[];
  previous: string | null;
  /** The name before an equals sign, until its value comes. */
  key: string | null;
  lastCall: CallFrame | null;
}

const openCall = (position: Position, line: number): void => {
  const { previous } = position;
  const frame: CallFrame = {
    kind: 'call',
    callee: isName(previous) ? previous : null,
    line,
    id: null,
    argument: 0,
    label: null,
    mapId: null,
    creatureId: null,
    creatureIds: [],
    placeMapIds: [],
    isCost: false,
    isNeverMade: false,
    isHidden: false,
  };
  position.frames.push(frame);
  position.lastCall = frame;
};

const advanceArgument = ({ frames }: Position): void => {
  const frame = frames.at(-1);
  if (frame?.kind === 'call') frame.argument += 1;
};

const openTable = (position: Position): void => {
  const parent = position.frames.at(-1);
  position.frames.push({ kind: 'table', key: position.key, parentKey: parent?.kind === 'table' ? parent.key : null, numbers: [], mapIds: [] });
  position.key = null;
};

/** The innermost call around the reader. */
const findCall = ({ frames }: Position): CallFrame | undefined => frames.findLast(isCall);

/** Hands what a table says to the call that it is an argument of. */
const closeTable = (table: TableFrame, call: CallFrame | undefined): void => {
  if (table.key === 'crs') call?.creatureIds.push(...table.numbers);
  const mapId = table.mapIds.at(-1);
  const isPlace = table.key === 'coord' || table.parentKey === 'coords';
  if (isPlace && mapId !== undefined && table.numbers.length >= 2) call?.placeMapIds.push(mapId);
};

/** The creatures or the object that an item under these calls belongs to. */
const findOwner = (calls: readonly CallFrame[]): Pick<FoundItem, 'creatureIds' | 'objectIds'> => {
  const nobody = { creatureIds: [], objectIds: [] };
  for (const { callee, id, creatureId, creatureIds } of calls) {
    if (callee !== null && NOT_DROPS.has(callee)) return nobody;
    if (callee === 'n' && id) return { ...nobody, creatureIds: [id] };
    if (callee === 'o' && id) return { ...nobody, objectIds: [id] };
    if (creatureId) return { ...nobody, creatureIds: [creatureId] };
    if (creatureIds.length > 0) return { ...nobody, creatureIds };
  }
  return nobody;
};

/** Notes what a finished call was about. The calls around it are given from the inside out. */
const closeCall = (call: CallFrame, around: readonly CallFrame[], input: ScanInput, sink: FindingSink): void => {
  const mapId = around.find((outer) => outer.mapId !== null)?.mapId ?? null;
  const instance = around.find(({ callee, label }) => (callee === 'instanceroot' || callee === 'inst') && label !== null)?.label ?? null;
  const isNeverMade = input.isNeverMade || around.some((outer) => outer.isNeverMade);
  const isHidden = around.some((outer) => outer.isHidden);
  if (call.callee === 'n' && call.id) sink.addCreature({ mobId: call.id, name: call.label, instance, placeMapIds: call.placeMapIds, mapId });
  else if (call.creatureId) sink.addCreature({ mobId: call.creatureId, name: call.label, instance, placeMapIds: [], mapId });
  else if (call.callee === 'i' && call.id && (isNeverMade || (!isHidden && !call.isCost))) {
    const owner = findOwner(around);
    sink.addItem({ itemId: call.id, isNeverMade, creatureIds: [...owner.creatureIds, ...call.creatureIds], objectIds: owner.objectIds });
  }
  for (const mobId of call.creatureIds) sink.addCreature({ mobId, name: null, instance, placeMapIds: [], mapId: call.mapId ?? mapId });
};

/** Notes a value with a name in front, such as `cr = 1234`. */
const readNamedValue = (call: CallFrame, key: string, value: number | null, mapId: number | null): void => {
  if ((key === 'cr' || key === 'crs') && value !== null) call.creatureIds.push(value);
  if ((key === 'creatureID' || key === 'npcID') && value !== null) call.creatureId = value;
  if (key === 'cost') call.isCost = true;
  if (key === 'mapID' && (value || mapId)) call.mapId = value ?? mapId;
};

/** Notes an argument of a call. */
const readArgument = (call: CallFrame, word: string, value: number | null, { previous, mapId }: { readonly previous: string | null; readonly mapId: number | null }): void => {
  if (call.argument === 0 && value !== null && previous === '(') call.id = value;
  if (mapId && (call.callee === 'maproot' || call.callee === 'm')) call.mapId = mapId;
  if (call.callee !== 'root') return;
  if (word.includes('NeverImplemented')) call.isNeverMade = true;
  if (HIDDEN_ROOT.test(word)) call.isHidden = true;
};

/** Notes a number, a name, or a text. */
const readValue = (position: Position, word: string, mapIds: ReadonlyMap<string, number>): void => {
  const { frames, previous, key } = position;
  const frame = frames.at(-1);
  if (!frame) return;
  const value = parseNumber(word);
  const mapId = word.startsWith('MAP.') ? (mapIds.get(word.slice(4)) ?? null) : null;
  if (frame.kind === 'call') readArgument(frame, word, value, { previous, mapId });
  else {
    if (value !== null && previous !== '=') frame.numbers.push(value);
    if (mapId) frame.mapIds.push(mapId);
  }
  if (previous !== '=' || !key) return;
  const call = findCall(position);
  if (call) readNamedValue(call, key, value, mapId);
  position.key = null;
};

/** The comment behind the line where a call starts is its name, with an optional title in angle brackets. */
const readComment = ({ lastCall }: Position, { text, line }: Token): void => {
  if (lastCall?.line === line && !lastCall.label) lastCall.label = text.replace(/^--\s*/, '').replace(/\s*<.*$/, '').trim() || null;
};

const closeFrame = (position: Position, input: ScanInput, sink: FindingSink): void => {
  const frame = position.frames.pop();
  if (frame?.kind === 'table') closeTable(frame, findCall(position));
  if (frame?.kind === 'call') closeCall(frame, position.frames.filter(isCall).toReversed(), input, sink);
};

/** Reads one file. */
const scanFile = (input: ScanInput, sink: FindingSink): void => {
  const position: Position = { frames: [], previous: null, key: null, lastCall: null };
  for (const token of splitTokens(input.text)) {
    const word = token.text;
    if (isComment(word)) {
      readComment(position, token);
      continue;
    }
    if (word === '(') openCall(position, token.line);
    else if (word === '{') openTable(position);
    else if (word === ')' || word === '}') closeFrame(position, input, sink);
    else if (word === ',') advanceArgument(position);
    else if (word === '=') position.key = position.previous;
    else if (!isLongText(word)) readValue(position, word, input.mapIds);
    position.previous = isLongText(word) ? 'text' : word;
  }
};

export { scanFile };
export type { FindingSink, FoundCreature, FoundItem, ScanInput };
