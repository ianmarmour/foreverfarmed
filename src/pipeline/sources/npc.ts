// A non-player character as the add-ons for WoW Forever know it.
import { type LuaTable, getNumber, getText, listTables } from './lua.ts';

/** A place on a zone's map, in percent from its left and top edge. Both are -1 for a place inside an instance. */
interface MapPoint {
  readonly x: number;
  readonly y: number;
}

/** The places where something stands, by zone ID. */
type Spawns = ReadonlyMap<number, readonly MapPoint[]>;

/** What one add-on knows about a character. Numbers are 0 where it knows nothing. */
interface NpcRecord {
  readonly name: string;
  readonly minLevel: number;
  readonly maxLevel: number;
  /** The game's number for its rank: 1 elite, 2 rare elite, 3 boss, and 4 rare. */
  readonly rank: number;
  readonly spawns: Spawns;
  readonly zoneId: number;
  /** The factions that it helps: `A`, `H`, or `AH`. */
  readonly friendlyTo: string | null;
  /** The number of its row in the client's table of factions. */
  readonly factionId: number;
}

/** Reads the places in a table of zones. */
const readSpawns = (zones: LuaTable): Spawns =>
  new Map(
    listTables(zones).map(([zoneId, points]) => [
      zoneId,
      listTables(points).flatMap(([, point]) => (point.size < 2 ? [] : [{ x: getNumber(point, 1), y: getNumber(point, 2) }])),
    ]),
  );

/** The factions under a key, or null when there are none. */
const readFriends = (row: LuaTable, key: string | number): string | null => getText(row, key) || null;

export { readFriends, readSpawns };
export type { MapPoint, NpcRecord, Spawns };
