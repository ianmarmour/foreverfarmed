// AllTheThings keeps the data of every version of the game in the same files, with lines such as `-- #if FOREVER` around the
// parts that only some versions have. This leaves the parts for WoW Forever, as AllTheThings' own parser does.
import { splitIntoBatches } from '../../requests/batch.ts';

/** The version of the game that the files are read for. */
interface GameVersion {
  /** Its name, such as `FOREVER`. */
  readonly phase: string;
  /** Its patch as numbers, such as 1, 60, 1, 71346. */
  readonly patch: readonly number[];
  /** Names that a condition can ask for. */
  readonly tags: ReadonlySet<string>;
}

/** The text between two directives, and the words of the one before it. */
interface Section {
  readonly command: readonly string[];
  readonly text: string;
}

/** A condition that the reader is inside of. */
interface Branch {
  /** Whether the part around the condition is kept, and no earlier branch of it was. */
  readonly isOpen: boolean;
  readonly isMet: boolean;
}

/** A directive with the rest of its line. */
const DIRECTIVE = /-- #([^\n]*)/;
/** When each phase of the game came out, in the order of AllTheThings' parser. */
const PHASES: ReadonlyMap<string, number> = new Map([
  ['UNKNOWN', 0],
  ['CLASSIC', 11],
  ['SEASON_OF_DISCOVERY', 16],
  ['FOREVER', 16],
  ['TBC', 17],
  ['WRATH', 30],
  ['CATA', 40],
  ['MOP', 50],
  ['WOD', 60],
  ['TRANSMOG', 69],
  ['LEGION', 70],
  ['BFA', 80],
  ['SL', 90],
  ['DF', 100],
  ['TWW', 110],
  ['MID', 120],
  ['TLT', 130],
]);

/** A patch as one number that grows with every patch. A lone number is a major version, or a finished one of 11 digits. */
const convertPatch = (parts: readonly (string | number)[]): number => {
  const [major = 0, minor = 0, patch = 0, build = 0] = parts;
  if (parts.length === 1) return String(major).length === 11 ? Number(major) : Number(major) * 1_000_000 + 100_000;
  return Number(`${major}${String(minor).padStart(2, '0')}${String(patch).padStart(2, '0')}${String(build).padStart(6, '0')}`);
};

const isReleased = (name: string, { phase, patch }: GameVersion): boolean => {
  const order = PHASES.get(name);
  return order === undefined ? convertPatch(patch) >= convertPatch(name.split('.')) : (PHASES.get(phase) ?? 0) >= order;
};

/** Whether a condition such as `IF NOT BEFORE TBC` is true. */
const isMet = ([kind = '', ...condition]: readonly string[], version: GameVersion): boolean => {
  const [name, argument] = condition;
  if (name === undefined) return kind === 'ELSE';
  if (version.tags.has(name)) return true;
  if (name === 'NOT') return !isMet([kind, ...condition.slice(1)], version);
  if (name === 'AFTER') return argument !== undefined && isReleased(argument, version);
  if (name === 'BEFORE') return argument !== undefined && !isReleased(argument, version);
  return PHASES.has(name) && version.phase === name;
};

const splitSections = (text: string): readonly Section[] => {
  // Splitting at a group keeps what it matched, so every second part is a directive.
  const [start = '', ...parts] = text.split(DIRECTIVE);
  const sections = splitIntoBatches(parts, 2).map(([line = '', after = '']) => ({ command: line.trim().toUpperCase().split(' '), text: after }));
  return [{ command: [], text: start }, ...sections];
};

/** The conditions around the text that follows a directive. */
const enterSection = (branches: readonly Branch[], command: readonly string[], version: GameVersion): readonly Branch[] => {
  const branch = branches.at(-1);
  if (command[0] === 'IF') return [...branches, { isOpen: branch ? branch.isOpen && branch.isMet : true, isMet: isMet(command, version) }];
  if (!branch) return branches;
  const isNext = command[0] === 'ELSE' || command[0] === 'ELSEIF' || command[0] === 'ELIF';
  return isNext ? [...branches.slice(0, -1), { isOpen: branch.isOpen && !branch.isMet, isMet: isMet(command, version) }] : branches.slice(0, -1);
};

/** Leaves out the parts of a file that are for other versions of the game. */
const applyDirectives = (text: string, version: GameVersion): string => {
  const sections = splitSections(text);
  const kept: string[] = [];
  let branches: readonly Branch[] = [];
  for (const [index, section] of sections.entries()) {
    branches = enterSection(branches, section.command, version);
    const branch = branches.at(-1);
    if (index === sections.length - 1) kept.push(section.text);
    else if (!branch || (branch.isOpen && branch.isMet)) kept.push(section.text.trimEnd());
  }
  return kept.join('');
};

export { applyDirectives };
export type { GameVersion };
