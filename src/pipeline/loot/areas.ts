// The zones of the game, from the client's table of areas.
import { type Row, readNumber } from '../table.ts';

/** A zone, or a part of one. */
interface Area {
  readonly name: string;
  readonly mapId: number;
  /** The area that it is a part of, or 0. */
  readonly parentId: number;
}

type Areas = ReadonlyMap<number, Area>;

/** How many steps up from an area to its zone are taken at most. */
const MOST_STEPS = 5;

const listAreas = (rows: readonly Row[]): Areas =>
  new Map(rows.map((row) => [readNumber(row, 'ID'), { name: row.AreaName_lang ?? '', mapId: readNumber(row, 'ContinentID'), parentId: readNumber(row, 'ParentAreaID') }]));

/** The zone that an area is a part of. */
const findZone = (areas: Areas, areaId: number, steps = MOST_STEPS): Area | null => {
  const area = areas.get(areaId);
  if (!area) return null;
  return area.parentId && areas.has(area.parentId) && steps > 0 ? findZone(areas, area.parentId, steps - 1) : area;
};

export { findZone, listAreas };
export type { Area, Areas };
