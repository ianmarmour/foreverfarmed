// Reads the game client's tables about zone maps. They are kept in the state folder, and downloaded again for a new build.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { downloadClientTable } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';
import { parseTable } from '../table.ts';

const wholeNumber = z.coerce.number().int();

/** A map of the game's world map. */
const mapSchema = z.object({ ID: wholeNumber, Name_lang: z.string(), Type: wholeNumber, System: wholeNumber });
/** A zone that a map shows. */
const assignmentSchema = z.object({ UiMapID: wholeNumber, AreaID: wholeNumber });
/** The art of a map. Phases other than 0 are looks that it has during an event. */
const artSchema = z.object({ UiMapID: wholeNumber, UiMapArtID: wholeNumber, PhaseID: wholeNumber });
/** A tile of a map's art. */
const tileSchema = z.object({ UiMapArtID: wholeNumber, LayerIndex: wholeNumber, RowIndex: wholeNumber, ColIndex: wholeNumber, FileDataID: wholeNumber });
/** A part of a map, such as a town or a road, that a player uncovers by going there. */
const overlaySchema = z.object({
  ID: wholeNumber,
  UiMapArtID: wholeNumber,
  OffsetX: wholeNumber,
  OffsetY: wholeNumber,
  TextureWidth: wholeNumber,
  TextureHeight: wholeNumber,
});
/** A tile of such a part. */
const overlayTileSchema = z.object({
  WorldMapOverlayID: wholeNumber,
  LayerIndex: wholeNumber,
  RowIndex: wholeNumber,
  ColIndex: wholeNumber,
  FileDataID: wholeNumber,
});

/** The rows of every table about zone maps. */
interface MapTables {
  readonly maps: readonly z.output<typeof mapSchema>[];
  readonly assignments: readonly z.output<typeof assignmentSchema>[];
  readonly arts: readonly z.output<typeof artSchema>[];
  readonly tiles: readonly z.output<typeof tileSchema>[];
  readonly overlays: readonly z.output<typeof overlaySchema>[];
  readonly overlayTiles: readonly z.output<typeof overlayTileSchema>[];
}

const TABLES = ['UiMap', 'UiMapAssignment', 'UiMapXMapArt', 'UiMapArtTile', 'WorldMapOverlay', 'WorldMapOverlayTile'] as const;
const buildSchema = z.string();

/** Downloads the tables of a new build, all or none, so that they always match each other. */
const updateTables = async (build: string, folder: string): Promise<void> => {
  const tables = await Promise.all(TABLES.map(async (name) => ({ name, text: await downloadClientTable(name, build) })));
  fs.mkdirSync(folder, { recursive: true });
  for (const { name, text } of tables) fs.writeFileSync(path.join(folder, `${name}.csv`), text);
  writeData(path.join(folder, 'build.json'), buildSchema, build);
};

const readMapTables = async (build: string, context: PipelineContext): Promise<MapTables> => {
  const folder = path.join(context.stateFolder, 'maps');
  if (readOptionalData(path.join(folder, 'build.json'), buildSchema) !== build) {
    await attempt(context, { task: () => updateTables(build, folder), consequence: 'The map tables stay as they were', fallback: undefined });
  }
  const readTable = <Row>(name: (typeof TABLES)[number], schema: z.ZodType<Row>): readonly Row[] =>
    z.array(schema).parse(parseTable(fs.readFileSync(path.join(folder, `${name}.csv`), 'utf8')));
  return {
    maps: readTable('UiMap', mapSchema),
    assignments: readTable('UiMapAssignment', assignmentSchema),
    arts: readTable('UiMapXMapArt', artSchema),
    tiles: readTable('UiMapArtTile', tileSchema),
    overlays: readTable('WorldMapOverlay', overlaySchema),
    overlayTiles: readTable('WorldMapOverlayTile', overlayTileSchema),
  };
};

export { readMapTables };
export type { MapTables };
