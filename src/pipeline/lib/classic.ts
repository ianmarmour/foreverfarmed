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

export interface Classic {
  items: Record<string, ClassicItem>;
  creatures: Record<string, ClassicCreature>;
  objects: Record<string, ClassicObject>;
  /** object -> every spawn of it */
  nodes: Record<string, ClassicNode[]>;
  /** pool -> [most up at once (0: no limit), the pool it belongs to (0: none)] */
  pools: Record<string, [number, number]>;
  fishing: Record<string, LootTable>;
  crafted: number[];
  vendor: number[];
}

export const CLASSIC_FILE = path.join(ROOT, 'source/classic.json.gz');

export function loadClassic(): Classic {
  const c = readJson<Classic | null>(CLASSIC_FILE, null);
  if (!c) throw new Error(`${CLASSIC_FILE} is missing: run npm run classic`);
  return c;
}
