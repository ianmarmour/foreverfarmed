import { z } from 'zod';
import { createTable, createWord } from './codec.ts';

/** A data source that the page credits. */
interface DataSource {
  readonly title: string;
  readonly repo: string;
  readonly licence?: string | undefined;
  /** The version that was read. */
  readonly rev?: string | undefined;
}

/** `loot/version.json`: which loot tables these are and what they are made from. */
interface LootVersion {
  readonly hash: string;
  /** The game client that they are for. */
  readonly build: string;
  /** When they were made, in Unix seconds. */
  readonly builtAt: number;
  /** How many files the loot pools are split into. */
  readonly pools: number;
  /** What players have recorded in WoW Forever. */
  readonly forever: {
    readonly kills: number;
    readonly mobs: number;
    readonly submissions: number;
    readonly recordedUntil: number;
  };
  readonly sources: readonly DataSource[];
}

/** `loot/names/<language>.json`: the names that differ from the English ones, by ID. */
interface TranslatedNames {
  readonly items: ReadonlyMap<number, string>;
  readonly mobs: ReadonlyMap<number, string>;
}

/** Where a picture is: a sheet's index in `sheets`, and its place on that sheet, row by row. */
interface IconSpot {
  readonly sheet: number;
  readonly position: number;
}

/** `icons.json`: the sheets with every item's picture. */
interface IconSheets {
  /** Pixels along each side of a picture. */
  readonly size: number;
  readonly columns: number;
  /** The file names in `icons/`. */
  readonly sheets: readonly string[];
  /** The place of each picture, by its key. */
  readonly spots: Readonly<Record<string, IconSpot>>;
}

/** The picture of a zone. */
interface ZoneMap {
  /** The ID in the file names `maps/<id>.webp` and `maps/<id>-hd.webp`. */
  readonly pictureId: number;
  readonly name: string;
}

/** The color of a tooltip line: plain, a green effect, a gold set or flavor text, or gray. */
type TooltipColor = 'plain' | 'effect' | 'gold' | 'gray';

/** One line of an item's tooltip. */
interface TooltipLine {
  readonly color: TooltipColor;
  readonly text: string;
  /** What stands at the right end of the line, such as a weapon's speed. */
  readonly end: string | null;
}

/** `loot/version.json`. */
const lootVersionSchema = z.strictObject({
  hash: z.string(),
  build: z.string(),
  builtAt: z.number(),
  pools: z.number(),
  forever: z.strictObject({ kills: z.number(), mobs: z.number(), submissions: z.number(), recordedUntil: z.number() }),
  sources: z.array(z.strictObject({ title: z.string(), repo: z.string(), licence: z.string().optional(), rev: z.string().optional() })).readonly(),
});

const storedNames = z.strictObject({ i: createTable(z.string()), n: createTable(z.string()) });
/** `loot/names/<language>.json`. */
const translatedNamesSchema = z.codec(storedNames, z.custom<TranslatedNames>(), {
  decode: ({ i: items, n: mobs }): TranslatedNames => ({ items, mobs }),
  encode: ({ items, mobs }): z.output<typeof storedNames> => ({ i: items, n: mobs }),
});

const storedSpot = z.tuple([z.number(), z.number()]);
const spotSchema = z.codec(storedSpot, z.custom<IconSpot>(), {
  decode: ([sheet, position]): IconSpot => ({ sheet, position }),
  encode: ({ sheet, position }): z.output<typeof storedSpot> => [sheet, position],
});

const storedIcons = z.strictObject({ size: z.number(), cols: z.number(), sheets: z.array(z.string()), at: z.record(z.string(), spotSchema) });
/** `icons.json`. */
const iconSheetsSchema = z.codec(storedIcons, z.custom<IconSheets>(), {
  decode: ({ size, cols, sheets, at }): IconSheets => ({ size, columns: cols, sheets, spots: at }),
  encode: ({ size, columns, sheets, spots }): z.output<typeof storedIcons> => ({ size, cols: columns, sheets: [...sheets], at: { ...spots } }),
});

const storedZoneMap = z.tuple([z.number(), z.string()]);
/** `maps.json`: the picture of each zone, by zone ID. */
const zoneMapsSchema = createTable(
  z.codec(storedZoneMap, z.custom<ZoneMap>(), {
    decode: ([pictureId, name]): ZoneMap => ({ pictureId, name }),
    encode: ({ pictureId, name }): z.output<typeof storedZoneMap> => [pictureId, name],
  }),
);

const colorSchema = createWord([[0, 'plain'], [1, 'effect'], [2, 'gold'], [3, 'gray']]);
const storedLine = z.union([z.tuple([colorSchema, z.string()]), z.tuple([colorSchema, z.string(), z.string()])]);
const tooltipLineSchema = z.codec(storedLine, z.custom<TooltipLine>(), {
  decode: ([color, text, end]): TooltipLine => ({ color, text, end: end ?? null }),
  encode: ({ color, text, end }): z.output<typeof storedLine> => (end === null ? [color, text] : [color, text, end]),
});
/** `tips/<language>/<n>.json`: the tooltips of the items whose ID leaves the remainder `n` when divided by 64, by item ID. */
const tooltipsSchema = createTable(z.array(tooltipLineSchema));

export { iconSheetsSchema, lootVersionSchema, tooltipsSchema, translatedNamesSchema, zoneMapsSchema };
export type { DataSource, IconSheets, IconSpot, LootVersion, TooltipColor, TooltipLine, TranslatedNames, ZoneMap };
