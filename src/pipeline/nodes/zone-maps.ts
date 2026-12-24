import type { ZoneMap } from '../../schema/catalog.ts';
import { type MapScale, type ZoneBox, measureScale } from '../../domain/zone.ts';
import { type Row, readNumber } from '../table.ts';

/** A zone's map and the part of the world that it shows. */
interface ZoneArea {
  readonly name: string;
  /** The ID of the map's picture. */
  readonly pictureId: number;
  /** The game map that the zone is on. */
  readonly mapId: number;
  readonly box: ZoneBox;
  readonly scale: MapScale;
}

/** Whether a row places a whole map, and not a part of it. */
const isWholeMap = (row: Row): boolean => row.UiMin_0 === '0' && row.UiMin_1 === '0' && row.UiMax_0 === '1' && row.UiMax_1 === '1';

/** Finds where each zone's map lies in the world, by zone ID. `assignments` is the client's table `UiMapAssignment`. */
const listZoneAreas = (zoneMaps: ReadonlyMap<number, ZoneMap>, assignments: readonly Row[]): ReadonlyMap<number, ZoneArea> => {
  // The first row of a picture counts, and a map keeps the last one that it gets.
  const rows = new Map(assignments.filter(isWholeMap).toReversed().map((row) => [readNumber(row, 'UiMapID'), row]));
  return new Map(
    [...zoneMaps].flatMap(([zoneId, { pictureId, name }]): (readonly [number, ZoneArea])[] => {
      const row = rows.get(pictureId);
      if (!row) return [];
      const box: ZoneBox = [readNumber(row, 'Region_0'), readNumber(row, 'Region_1'), readNumber(row, 'Region_3'), readNumber(row, 'Region_4')];
      return [[zoneId, { name, pictureId, mapId: readNumber(row, 'MapID'), box, scale: measureScale(box) }]];
    }),
  );
};

export { listZoneAreas };
export type { ZoneArea };
