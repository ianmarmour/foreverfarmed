// Puts together what players recorded of each mob in WoW Forever: the corpses of Forever Drop Tables, and those of Wowhead for
// the mobs that it knows too few of.
import type { ClassicWorld } from '../../sources/classic.ts';
import type { DropCount, RecordedMob, RecordedSkins } from '../../sources/drop-tables.ts';
import type { RecordedLoot, WowheadRecord } from '../../sources/wowhead.ts';
import { type ItemClass, type ItemBook } from '../items/item-book.ts';
import { isLeather, isQuestClass } from '../items/categories.ts';
import type { KnownNpc } from '../npcs.ts';

/** What the recordings are put together from. */
interface RecordingSources {
  readonly recorded: ReadonlyMap<number, RecordedMob>;
  readonly pages: ReadonlyMap<number, WowheadRecord>;
  readonly world: Pick<ClassicWorld, 'creatures'>;
  readonly npcs: ReadonlyMap<number, KnownNpc>;
  /** The quest items that no recorder notes. */
  readonly questItemIds: ReadonlySet<number>;
  readonly findClass: ItemBook['findClass'];
}

/** Everything that was recorded of a mob's corpses. */
interface MobRecording {
  /** The corpses that someone looked into. */
  readonly corpses: number;
  /** Those of them that Forever Drop Tables recorded. */
  readonly ownCorpses: number;
  readonly items: ReadonlyMap<number, DropCount>;
  /** The copper of a corpse on average, or null when too few were recorded. */
  readonly coin: number | null;
  /** The part of the kills that leave a corpse to loot. */
  readonly lootShare: number;
}

interface Recordings {
  readonly find: (mobId: number) => MobRecording | null;
  readonly findSkins: (mobId: number) => RecordedSkins | null;
  /** Whether an item drops only for players on its quest. */
  readonly isQuestDrop: (mobId: number, itemId: number) => boolean;
  /** Whether only the corpses of Forever Drop Tables say how often a mob gives an item. */
  readonly isOwnOnly: (mobId: number, itemId: number) => boolean;
  /** How many of an item a drop has in the 1.12 game. */
  readonly findClassicStack: (itemId: number) => number;
}

/** Corpses with this many copies of an item say how many a drop usually is. */
const ENOUGH_DROPS = 5;
/** Coin counts from this many opened corpses on. */
const ENOUGH_CORPSES = 10;
/** The part of the corpses with coin in it, over the 41 mobs with 15 or more recorded ones. */
const COIN_SHARE = 0.73;
/**
 * The part of the kills that leave a corpse, for normal mobs and for the others. A mob's own kills are added to this many
 * usual ones, as one or two kills without a corpse don't mean that it never leaves one.
 */
const LOOT_SHARE = { normal: 0.85, other: 0.98 };
const USUAL_KILLS = 5;
/**
 * The coin on record is that of the whole corpse, in a party too: a mob gives 0.9 times as much in a group of five as alone,
 * over the 107 mobs with 15 or more corpses of each. Too few raids are recorded to tell.
 */
const LARGEST_PARTY = 5;
/** E'ko drops only for players with a Cache of Mau'ari. */
const EKO = { first: 12430, last: 12436 };

const addCount = (counts: Map<number, DropCount>, itemId: number, { drops, units }: DropCount): void => {
  const count = counts.get(itemId) ?? { drops: 0, units: 0 };
  counts.set(itemId, { drops: count.drops + drops, units: count.units + units });
};

/** How many of each item a drop usually is, over all recorded ones. */
const measureStacks = (recorded: ReadonlyMap<number, RecordedMob>): ReadonlyMap<number, number> => {
  const counts = new Map<number, DropCount>();
  for (const { groups } of recorded.values()) for (const { items } of groups) for (const [itemId, count] of items) addCount(counts, itemId, count);
  return new Map([...counts].filter(([, { drops }]) => drops >= ENOUGH_DROPS).map(([itemId, { drops, units }]) => [itemId, units / drops]));
};

/** The same in the 1.12 game, over every mob that has the item. */
const measureClassicStacks = ({ creatures }: Pick<ClassicWorld, 'creatures'>): ReadonlyMap<number, number> => {
  const totals = new Map<number, { units: number; chance: number }>();
  for (const { loot } of creatures.values()) {
    for (const [itemId, { chance, count }] of loot ?? []) {
      if (chance <= 0) continue;
      const total = totals.get(itemId) ?? { units: 0, chance: 0 };
      totals.set(itemId, { units: total.units + count, chance: total.chance + chance });
    }
  }
  return new Map([...totals].map(([itemId, { units, chance }]) => [itemId, units / chance]));
};

/** Adds what a page of Wowhead counted, which doesn't always say how many a drop was. */
const addPage = (counts: Map<number, DropCount>, { drops }: RecordedLoot, findStack: (itemId: number) => number): void => {
  for (const [itemId, { seen, average }] of drops) addCount(counts, itemId, { drops: seen, units: seen * (average ?? findStack(itemId)) });
};

const sumGroups = (mob: RecordedMob | undefined, pick: (group: RecordedMob['groups'][number]) => number): number => (mob?.groups ?? []).reduce((total, group) => total + pick(group), 0);

/** The copper of a corpse on average. Wowhead has the average of the corpses with coin, which is within 3% of ours. */
const measureCoin = (mob: RecordedMob | undefined, page: WowheadRecord | undefined): number | null => {
  const pickParty = (pick: (group: RecordedMob['groups'][number]) => number): number => sumGroups(mob, (group) => (group.groupSize <= LARGEST_PARTY ? pick(group) : 0));
  const opened = pickParty((group) => group.opened);
  if (opened < ENOUGH_CORPSES) return page?.coin ? page.coin * COIN_SHARE : null;
  return pickParty(({ coin }) => coin.drops) > 0 ? pickParty(({ coin }) => coin.copper) / opened : null;
};

/** Adds the corpses that Wowhead's players skinned to our own. */
const addUpSkins = (own: RecordedSkins | null, page: RecordedLoot | null, findStack: (itemId: number) => number): RecordedSkins | null => {
  if (!page) return own;
  const items = new Map<number, DropCount>();
  addPage(items, page, findStack);
  for (const [itemId, count] of own?.items ?? []) addCount(items, itemId, count);
  return { skinned: page.total + (own?.skinned ?? 0), items };
};

/** Tells which items follow their own rules. */
const createItemRules = ({ world, questItemIds, findClass }: RecordingSources): Pick<Recordings, 'isQuestDrop' | 'isOwnOnly'> => {
  const isQuestDrop = (mobId: number, itemId: number): boolean => {
    // The 1.12 table knows best: an item of the quest kind can drop for everyone, such as Winterfall E'ko.
    const classic = world.creatures.get(mobId)?.loot?.get(itemId);
    return classic ? classic.isForQuest : questItemIds.has(itemId) || isQuestClass(findClass(itemId));
  };
  // Wowhead has skins among the drops: 20% Thick Leather for Nightmare Whelps, where none of our 214 corpses had one.
  const isSkin = (mobId: number, itemClass: ItemClass, itemId: number): boolean => {
    const creature = world.creatures.get(mobId);
    return isLeather(itemClass) && (!creature?.loot?.has(itemId) || creature.skins !== null);
  };
  return { isQuestDrop, isOwnOnly: (mobId, itemId) => isQuestDrop(mobId, itemId) || (itemId >= EKO.first && itemId <= EKO.last) || isSkin(mobId, findClass(itemId), itemId) };
};

const createRecordings = (sources: RecordingSources): Recordings => {
  const { recorded, pages, world, npcs } = sources;
  const stacks = measureStacks(recorded);
  const classicStacks = measureClassicStacks(world);
  const findClassicStack = (itemId: number): number => classicStacks.get(itemId) ?? 1;
  const rules = createItemRules(sources);

  const measureLootShare = (mobId: number): number => {
    const rank = npcs.get(mobId)?.rank || world.creatures.get(mobId)?.rank || pages.get(mobId)?.rank;
    const mob = recorded.get(mobId);
    const kills = sumGroups(mob, (group) => group.kills);
    const corpses = Math.min(sumGroups(mob, (group) => group.corpses), kills);
    return (corpses + USUAL_KILLS * (rank ? LOOT_SHARE.other : LOOT_SHARE.normal)) / (kills + USUAL_KILLS);
  };

  const find = (mobId: number): MobRecording | null => {
    const mob = recorded.get(mobId);
    const page = pages.get(mobId);
    if (!mob && !page) return null;
    const items = new Map<number, DropCount>();
    for (const group of mob?.groups ?? []) for (const [itemId, count] of group.items) addCount(items, itemId, count);
    if (page?.loot) {
      const drops = new Map([...page.loot.drops].filter(([itemId]) => !rules.isOwnOnly(mobId, itemId)));
      addPage(items, { ...page.loot, drops }, (itemId) => stacks.get(itemId) ?? findClassicStack(itemId));
    }
    const ownCorpses = sumGroups(mob, (group) => group.opened);
    return { corpses: ownCorpses + (page?.loot?.total ?? 0), ownCorpses, items, coin: measureCoin(mob, page), lootShare: measureLootShare(mobId) };
  };

  return {
    ...rules,
    find,
    findSkins: (mobId) => addUpSkins(recorded.get(mobId)?.skins ?? null, pages.get(mobId)?.skins ?? null, (itemId) => stacks.get(itemId) ?? 1),
    findClassicStack,
  };
};

export { createRecordings };
export type { MobRecording, RecordingSources, Recordings };
