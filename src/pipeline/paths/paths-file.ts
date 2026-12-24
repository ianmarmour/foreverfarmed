// `paths/<zone>.json`, or `paths/<zone>.ore.json` for ores: the ways between the sites of a zone. The routes step finds loops
// with them.
import { z } from 'zod';
import { createTable } from '../../schema/codec.ts';
import type { SiteFight } from './mob-cost.ts';

/** The way from a site to another one. */
interface SiteLeg {
  /** The other site's index in the zone's `sites`. */
  readonly site: number;
  readonly rideYards: number;
  readonly swimYards: number;
  /** The line of the way, as an index in the file of the lines. */
  readonly line: number;
  /** Seconds lost to mobs on the way, and the health of those that are fought. */
  readonly mobSeconds: number;
  readonly mobHealth: number;
}

/** Travel between the herbs of a zone, or between its ores. */
interface ZonePaths {
  /** The shares of health that a drop down a cliff may cost. */
  readonly falls: readonly number[];
  /** For each of the falls, the ways from each site to the closest others, by the site's index in the zone's `sites`. */
  readonly legs: readonly ReadonlyMap<number, readonly SiteLeg[]>[];
  /** What has to be fought at each site, for those that mobs are close to. */
  readonly fights: ReadonlyMap<number, SiteFight>;
}

const legColumns = [z.number(), z.number(), z.number(), z.number()] as const;
const storedLeg = z.union([z.tuple([...legColumns]), z.tuple([...legColumns, z.number(), z.number()])]);
const legSchema = z.codec(storedLeg, z.custom<SiteLeg>(), {
  decode: ([site, rideYards, swimYards, line, mobSeconds = 0, mobHealth = 0]): SiteLeg => ({ site, rideYards, swimYards, line, mobSeconds, mobHealth }),
  encode: ({ site, rideYards, swimYards, line, mobSeconds, mobHealth }): z.output<typeof storedLeg> =>
    mobSeconds > 0 ? [site, rideYards, swimYards, line, mobSeconds, mobHealth] : [site, rideYards, swimYards, line],
});

const storedFight = z.tuple([z.number(), z.number()]);
const fightSchema = z.codec(storedFight, z.custom<SiteFight>(), {
  decode: ([health, isOverwhelming]): SiteFight => ({ health, isOverwhelming: isOverwhelming === 1 }),
  encode: ({ health, isOverwhelming }): z.output<typeof storedFight> => [health, Number(isOverwhelming)],
});

const storedPaths = z.strictObject({ falls: z.array(z.number()), legs: z.array(createTable(z.array(legSchema).readonly())), fight: createTable(fightSchema).optional() });
/** `paths/<zone>.json`. */
const zonePathsSchema = z.codec(storedPaths, z.custom<ZonePaths>(), {
  decode: ({ falls, legs, fight }): ZonePaths => ({ falls, legs, fights: fight ?? new Map() }),
  encode: ({ falls, legs, fights }): z.output<typeof storedPaths> => ({ falls: [...falls], legs: [...legs], ...(fights.size > 0 ? { fight: fights } : {}) }),
});

/** `paths/<zone>.shapes.json`: the lines of the ways, as x and y in turn, in hundredths of a percent of the zone map. */
const pathLinesSchema = z.array(z.array(z.number()).readonly()).readonly();

export { pathLinesSchema, zonePathsSchema };
export type { SiteLeg, ZonePaths };
