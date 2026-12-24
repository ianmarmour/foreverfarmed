// The 1.12 fallback data (source/classic.json.gz), made once by extract-classic.ts from the CMaNGOS classic-db dump.
// Forever's own sources have the drop rates players measured, but not vendor-independent things like spawn
// counts, skinning/fishing/node tables, stack sizes per drop or which items professions make. Those come from here.
import path from 'node:path';
import { ROOT, readJson } from './util.ts';

/** item -> [P(at least one per loot), expected count per loot, 1 if it's a quest drop] */
export type LootTable = Record<string, [number, number] | [number, number, 1]>;

/** [sellPrice, bonding, class, subclass, quality, stackable, name] */
export type ClassicItem = [number, number, number, number, number, number, string];

export interface ClassicCreature {
  gold: [number, number];
  spawns: number;
  /** Typical respawn timer in seconds (averaged so that live * 3600 / respawn is the kills per hour all spawns allow). */
  respawn?: number;
  /** How many are up at once: spawn points that pick among several mobs, and pools that keep only some points alive, count in part. */
  live?: number;
  /** Health (the middle of its level range), so a kill takes hp / your DPS seconds. */
  hp?: number;
  /** Typical yards from one spawn point to the nearest other one (the run between kills when all are up). */
  gap?: number;
  /** Melee damage a second, and the level (the middle of its range). */
  dps?: number;
  level?: number;
  type: number;
  rank: number;
  event?: 1;
  loot?: LootTable;
  skin?: LootTable;
  map?: number;
}

export interface ClassicObject {
  name: string;
  loot: LootTable;
  lock: number;
  spawns: number;
  /** times it can be looted before it despawns, [least, most] (absent: once) */
  uses?: [number, number];
}

/** One spawn of a lootable object: [map, x, y, z (world yards), respawn seconds, pool (0: none)]. */
export type ClassicNode = [number, number, number, number, number, number];

/** How a mob moves about when no one's near: up to so many yards from its spot, or along a path (x, y, z after x, y, z). */
export type Roams = number | number[];
export interface Classic {
  items: Record<string, ClassicItem>;
  creatures: Record<string, ClassicCreature>;
  objects: Record<string, ClassicObject>;
  /** object -> every spawn of it */
  nodes: Record<string, ClassicNode[]>;
  /** creature -> every spawn of it inside an instance (dungeon, raid or battleground): [map, x, y, z (world yards), how
   *  many of it are up there on average (less than one where the point picks among several creatures, or the creature
   *  among several points), how it moves about (Roams)] */
  inside: Record<string, [number, number, number, number, number, Roams?][]>;
  /** objects inside dungeons and raids that are clicked, not looted (for quests): id -> [name, [map, x, y, z][]] */
  fixtures: Record<string, [string, [number, number, number, number][]]>;
  /** pool -> [most up at once (0: no limit), the pool it belongs to (0: none)] */
  pools: Record<string, [number, number]>;
  fishing: Record<string, LootTable>;
  crafted: number[];
  vendor: number[];
}

/** A mob's melee damage a second when 1.12 has none for it (Forever's new mobs): the median of 1.12's mobs of its level
 *  and kind (elite or not), the nearest level below that has a few. */
export function dpsByLevel(c: Classic): (level: number, elite: boolean) => number {
  const by = new Map<string, number[]>();
  for (const x of Object.values(c.creatures)) if (x.dps && x.level) { const k = `${x.level}/${x.rank === 1 || x.rank === 2 || x.rank === 3 ? 1 : 0}`; (by.get(k) ?? by.set(k, []).get(k)!).push(x.dps); }
  const median = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1]!;
  return (level, elite) => {
    for (let l = Math.min(63, Math.max(1, level)); l > 0; l--) { const a = by.get(`${l}/${elite ? 1 : 0}`); if (a && a.length >= 5) return median(a); }
    return elite ? 60 : 20;
  };
}

export const CLASSIC_FILE = path.join(ROOT, 'source/classic.json.gz');

export function loadClassic(): Classic {
  const c = readJson<Classic | null>(CLASSIC_FILE, null);
  if (!c) throw new Error(`${CLASSIC_FILE} is missing: run npm run classic`);
  return c;
}
