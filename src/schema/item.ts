import { z } from 'zod';
import { createTable, createWord, hasBit, packBits } from './codec.ts';

/** How good an item is, which its name's color shows in the game. */
type Quality = 'poor' | 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'artifact' | 'heirloom';

/** A mob that drops an item, or gives it when skinned. */
interface MobSource {
  readonly kind: 'loot' | 'skinning';
  readonly mobId: number;
  /** Percent of kills that give it. */
  readonly chance: number;
  /** Units a kill gives on average. */
  readonly units: number;
  /** Whether it is a poor farm: a rare, a boss, or a mob in a raid or a town. */
  readonly isPoorFarm: boolean;
}

/** A plant, a vein, or fishing water that gives an item. */
interface GatherSource {
  readonly kind: 'herbalism' | 'mining' | 'fishing';
  /** The node's name, or empty for open water. */
  readonly name: string;
  readonly place: string;
  /** The profession skill it needs. */
  readonly skill: number;
  /** Percent of gathers that give it. */
  readonly chance: number;
  /** Units a gather gives on average. */
  readonly units: number;
}

/** One way to get an item. */
type ItemSource = MobSource | GatherSource;

/** Where an item comes from: nobody knows yet, vendors with unlimited stock, or its best sources first. */
type ItemOrigin = 'unknown' | 'vendor' | readonly ItemSource[];

/** An item and what is always true of it, on every auction house. */
interface Item {
  readonly name: string;
  readonly quality: Quality;
  /** The key of its category in `meta.json`. */
  readonly category: string;
  /** The key of its picture in `icons.json`. */
  readonly icon: string | null;
  /** Copper a vendor pays for one. */
  readonly vendorPrice: number;
  readonly origin: ItemOrigin;
  /** How many sources there are, including those that `origin` leaves out. */
  readonly sourceCount: number;
  readonly requiredLevel: number;
  readonly bindsOnPickup: boolean;
  readonly isQuestItem: boolean;
  /** Whether WoW Forever added it. */
  readonly isNew: boolean;
  readonly isCrafted: boolean;
}

const BINDS_ON_PICKUP = 1;
const QUEST_ITEM = 2;
const NEW_IN_FOREVER = 4;
const CRAFTED = 8;

const qualitySchema = createWord([
  ['P', 'poor'],
  ['C', 'common'],
  ['U', 'uncommon'],
  ['R', 'rare'],
  ['E', 'epic'],
  ['L', 'legendary'],
  ['A', 'artifact'],
  ['H', 'heirloom'],
]);

const mobKindSchema = createWord([['m', 'loot'], ['s', 'skinning']]);
const gatherKindSchema = createWord([['h', 'herbalism'], ['o', 'mining'], ['f', 'fishing']]);
const storedMobSource = z.tuple([mobKindSchema, z.number(), z.number(), z.number(), z.number()]);
const storedGatherSource = z.tuple([gatherKindSchema, z.number(), z.number(), z.number(), z.string(), z.string(), z.number()]);
const storedSource = z.union([storedMobSource, storedGatherSource]);

const isMobSource = (source: ItemSource): source is MobSource => 'mobId' in source;

const sourceSchema = z.codec(storedSource, z.custom<ItemSource>(), {
  decode: (stored): ItemSource => {
    if (stored.length === 5) {
      const [kind, chance, units, isPoorFarm, mobId] = stored;
      return { kind, mobId, chance, units, isPoorFarm: isPoorFarm === 1 };
    }
    const [kind, chance, units, , name, place, skill] = stored;
    return { kind, name, place, skill, chance, units };
  },
  encode: (source): z.output<typeof storedSource> =>
    isMobSource(source)
      ? [source.kind, source.chance, source.units, Number(source.isPoorFarm), source.mobId]
      : [source.kind, source.chance, source.units, 0, source.name, source.place, source.skill],
});

const storedOrigin = z.union([z.null(), z.literal('v'), z.array(sourceSchema)]);
const originSchema = z.codec(storedOrigin, z.custom<ItemOrigin>(), {
  decode: (stored): ItemOrigin => {
    if (stored === null) return 'unknown';
    return stored === 'v' ? 'vendor' : stored;
  },
  encode: (origin): z.output<typeof storedOrigin> => {
    if (origin === 'unknown') return null;
    return origin === 'vendor' ? 'v' : [...origin];
  },
});

const storedItem = z.tuple([z.string(), qualitySchema, z.string(), z.string().nullable(), z.number(), originSchema, z.number(), z.number(), z.number()]);
const itemSchema = z.codec(storedItem, z.custom<Item>(), {
  decode: ([name, quality, category, icon, vendorPrice, origin, flags, sourceCount, requiredLevel]): Item => ({
    name,
    quality,
    category,
    icon,
    vendorPrice,
    origin,
    sourceCount,
    requiredLevel,
    bindsOnPickup: hasBit(flags, BINDS_ON_PICKUP),
    isQuestItem: hasBit(flags, QUEST_ITEM),
    isNew: hasBit(flags, NEW_IN_FOREVER),
    isCrafted: hasBit(flags, CRAFTED),
  }),
  encode: (item): z.output<typeof storedItem> => {
    const flags = packBits([[item.bindsOnPickup, BINDS_ON_PICKUP], [item.isQuestItem, QUEST_ITEM], [item.isNew, NEW_IN_FOREVER], [item.isCrafted, CRAFTED]]);
    return [item.name, item.quality, item.category, item.icon, item.vendorPrice, item.origin, flags, item.sourceCount, item.requiredLevel];
  },
});

/** `loot/items.json`: every item by ID. */
const itemsSchema = createTable(itemSchema);

export { isMobSource, itemSchema, itemsSchema };
export type { GatherSource, Item, ItemOrigin, ItemSource, MobSource, Quality };
