// What it costs to ride through a zone's mobs. A mob that notices a rider chases, dazes, and dismounts them, so it is fought.
import { findAggroRadius } from '../../domain/aggro.ts';
import { calculatePullDamage } from '../../domain/combat.ts';
import { SQUARE_YARDS } from '../client/terrain.ts';
import type { Attacker } from '../nodes/attackers.ts';
import { type GridPlace, type ZoneGrid, findGridPlace } from './zone-grid.ts';

/** What the mobs around each square cost for each yard on it. */
interface MobCost {
  readonly seconds: Float32Array;
  /** The health that has to be fought down. */
  readonly health: Float32Array;
}

/** What a gatherer has to fight at a site. */
interface SiteFight {
  readonly health: number;
  /** Whether the mobs there would kill the gatherer. */
  readonly isOverwhelming: boolean;
}

/** The gatherer that paths are worked out for. The site scales fights to the damage of its reader's character. */
const GATHERER = { damagePerSecond: 350, health: 5000 };
const REMOUNT_SECONDS = 3;
/** Seconds for each yard near a mob that would kill the gatherer. Paths go around it unless there is no other way. */
const DEADLY_SECONDS = 120;

const isOverwhelming = (attackers: readonly Attacker[]): boolean => calculatePullDamage(attackers, GATHERER.damagePerSecond) > GATHERER.health;

/** Measures the yards from the middle of a square to a place. */
const measureYards = (row: number, column: number, place: GridPlace): number => Math.hypot(place.row - row - 0.5, place.column - column - 0.5) * SQUARE_YARDS;

/** Adds up the cost of all mobs. That of a fight is spread over the way straight through the circle where a mob notices. */
const measureMobCost = (grid: ZoneGrid, attackers: readonly Attacker[]): MobCost => {
  const { rowCount, columnCount } = grid;
  const [seconds, health] = [new Float32Array(rowCount * columnCount), new Float32Array(rowCount * columnCount)];
  for (const attacker of attackers) {
    const [place, radius] = [findGridPlace(grid, attacker), findAggroRadius(attacker.level)];
    const isDeadly = isOverwhelming([attacker]);
    const secondsPerYard = isDeadly ? DEADLY_SECONDS : (attacker.health / GATHERER.damagePerSecond + REMOUNT_SECONDS) / (2 * radius);
    const healthPerYard = isDeadly ? 0 : attacker.health / (2 * radius);
    const [centerRow, centerColumn, span] = [Math.floor(place.row), Math.floor(place.column), Math.ceil(radius / SQUARE_YARDS)];
    for (let row = Math.max(0, centerRow - span); row <= Math.min(rowCount - 1, centerRow + span); row += 1) {
      for (let column = Math.max(0, centerColumn - span); column <= Math.min(columnCount - 1, centerColumn + span); column += 1) {
        if (measureYards(row, column, place) > radius) continue;
        const square = row * columnCount + column;
        seconds[square] = (seconds[square] ?? 0) + secondsPerYard;
        health[square] = (health[square] ?? 0) + healthPerYard;
      }
    }
  }
  return { seconds, health };
};

/** Finds the fight with every mob that notices a gatherer who stands on a square, or null when none does. */
const findSiteFight = (grid: ZoneGrid, attackers: readonly Attacker[], square: number): SiteFight | null => {
  const [row, column] = [Math.floor(square / grid.columnCount), square % grid.columnCount];
  const pulled = attackers.filter((attacker) => measureYards(row, column, findGridPlace(grid, attacker)) <= findAggroRadius(attacker.level));
  if (pulled.length === 0) return null;
  return { health: pulled.reduce((total, { health }) => total + health, 0), isOverwhelming: isOverwhelming(pulled) };
};

export { GATHERER, findSiteFight, measureMobCost };
export type { MobCost, SiteFight };
