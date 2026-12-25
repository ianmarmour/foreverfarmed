// Makes the loot table of every mob: each item that any source has for it and that still is in the game.
import type { Drop } from '../../../schema/mob.ts';
import { roundDigits } from '../../round.ts';
import type { Findings } from '../../sources/all-the-things/database.ts';
import type { ClassicLoot, ClassicWorld } from '../../sources/classic.ts';
import type { RecordedMob, RecordedSkins } from '../../sources/drop-tables.ts';
import type { QuestieItem } from '../../sources/questie.ts';
import type { WowheadRecord } from '../../sources/wowhead.ts';
import { isLeather } from '../items/categories.ts';
import type { ItemBook } from '../items/item-book.ts';
import { estimateDrop } from './rates.ts';
import type { MobRecording, Recordings } from './recordings.ts';

/** What the loot tables are made from. */
interface PoolSources {
  readonly book: Pick<ItemBook, 'isInGame' | 'findClass' | 'findStackSize'>;
  readonly recordings: Recordings;
  readonly recorded: ReadonlyMap<number, RecordedMob>;
  readonly pages: ReadonlyMap<number, WowheadRecord>;
  readonly world: Pick<ClassicWorld, 'creatures'>;
  readonly questieItems: ReadonlyMap<number, QuestieItem>;
  readonly findings: Pick<Findings, 'creatureDrops'>;
  readonly questItemIds: ReadonlySet<number>;
}

/** What a mob gives, from the most units a kill to the least, and what was recorded of it. */
interface MobLoot {
  readonly drops: readonly Drop[];
  readonly skins: readonly Drop[];
  readonly recording: MobRecording | null;
}

/** The skinned corpses that make players' counts better than the 1.12 table. */
const ENOUGH_SKINS = 10;
/** An item's usual rate starts at 1% on this many corpses, as an item seen twice on 3 corpses isn't a drop at 67%. */
const USUAL_START = { corpses: 20, drops: 0.2 };

/** The items that a source has for a mob without saying how often they drop, by mob ID. */
const listNamedDrops = ({ book, recordings, pages, questieItems, findings }: PoolSources): ReadonlyMap<number, ReadonlySet<number>> => {
  const named = new Map<number, Set<number>>();
  const add = (mobId: number, itemId: number): void => {
    const items = named.get(mobId) ?? new Set();
    named.set(mobId, items.add(itemId));
  };
  for (const [itemId, { mobIds }] of questieItems) if (book.isInGame(itemId)) for (const mobId of mobIds) add(mobId, itemId);
  for (const [itemId, mobIds] of findings.creatureDrops) if (book.isInGame(itemId)) for (const mobId of mobIds) add(mobId, itemId);
  for (const [mobId, { loot }] of pages) {
    for (const itemId of loot?.drops.keys() ?? []) {
      const isSkin = isLeather(book.findClass(itemId)) && recordings.isOwnOnly(mobId, itemId);
      if (book.isInGame(itemId) && !isSkin) add(mobId, itemId);
    }
  }
  return named;
};

/** The rate of each item over every mob that gave it, from 0 to 1. */
const measureUsualRates = ({ recordings, recorded, pages }: PoolSources): ReadonlyMap<number, number> => {
  const totals = new Map<number, { drops: number; corpses: number }>();
  for (const mobId of new Set([...recorded.keys(), ...pages.keys()])) {
    const recording = recordings.find(mobId);
    if (!recording || recording.corpses === 0) continue;
    for (const [itemId, { drops }] of recording.items) {
      const total = totals.get(itemId) ?? { drops: 0, corpses: 0 };
      const corpses = recordings.isOwnOnly(mobId, itemId) ? recording.ownCorpses : recording.corpses;
      totals.set(itemId, { drops: total.drops + drops, corpses: total.corpses + corpses });
    }
  }
  return new Map([...totals].map(([itemId, { drops, corpses }]) => [itemId, Math.min(1, (drops + USUAL_START.drops) / (corpses + USUAL_START.corpses))]));
};

const createSkin = (itemId: number, share: number, units: number, isSkinningMeasured: boolean): Drop => ({
  itemId,
  chance: roundDigits(share * 100),
  units: roundDigits(units),
  isQuestOnly: false,
  isRateUnknown: false,
  isSkinningMeasured,
  isMeasured: false,
  isUnseen: false,
  isRough: false,
});

/** What skinning gives: players' counts once there are enough of them, and the 1.12 table until then. */
const listSkins = (counted: RecordedSkins | null, classic: ClassicLoot | null, { isInGame }: Pick<ItemBook, 'isInGame'>): readonly Drop[] => {
  if (counted && (counted.skinned >= ENOUGH_SKINS || (counted.skinned > 0 && !classic))) {
    return [...counted.items]
      .filter(([itemId]) => isInGame(itemId))
      .toSorted(([first], [second]) => first - second)
      .map(([itemId, { drops, units }]) => createSkin(itemId, drops / counted.skinned, units / counted.skinned, true));
  }
  return [...(classic ?? [])].filter(([itemId]) => isInGame(itemId)).map(([itemId, { chance, count }]) => createSkin(itemId, chance, count, false));
};

/** The loot of every mob that gives something, by mob ID. */
const createMobLoot = (sources: PoolSources): ReadonlyMap<number, MobLoot> => {
  const { book, recordings, recorded, world, questItemIds } = sources;
  const namedDrops = listNamedDrops(sources);
  const usualRates = measureUsualRates(sources);

  const listDrops = (mobId: number, recording: MobRecording | null): readonly Drop[] => {
    const loot = world.creatures.get(mobId)?.loot;
    const itemIds = new Set([...(loot?.keys() ?? []), ...(recording?.items.keys() ?? []), ...(namedDrops.get(mobId) ?? [])]);
    return [...itemIds]
      .filter(book.isInGame)
      .map((itemId) =>
        estimateDrop({
          itemId,
          classic: loot?.get(itemId) ?? null,
          seen: recording?.items.get(itemId) ?? null,
          corpses: (recordings.isOwnOnly(mobId, itemId) ? recording?.ownCorpses : recording?.corpses) ?? 0,
          lootShare: recording?.lootShare ?? 1,
          isQuestOnly: recordings.isQuestDrop(mobId, itemId),
          isUnrecorded: questItemIds.has(itemId),
          usualRate: usualRates.get(itemId) ?? 0,
          stackSize: book.findStackSize(itemId),
          classicStack: recordings.findClassicStack(itemId),
        }),
      )
      .toSorted((first, second) => second.units - first.units || second.chance - first.chance);
  };

  const mobIds = new Set([...world.creatures.keys(), ...recorded.keys(), ...namedDrops.keys()]);
  return new Map(
    [...mobIds].flatMap((mobId) => {
      const recording = recordings.find(mobId);
      const drops = listDrops(mobId, recording);
      const skins = listSkins(recordings.findSkins(mobId), world.creatures.get(mobId)?.skins ?? null, book);
      return drops.length > 0 || recording ? [[mobId, { drops, skins, recording }] as const] : [];
    }),
  );
};

export { createMobLoot };
export type { MobLoot, PoolSources };
