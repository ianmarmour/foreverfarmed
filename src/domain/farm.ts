// What an hour of killing one mob over and over earns.
import type { KillValue } from '../schema/market.ts';
import type { Mob, MobRank, PlaceKind } from '../schema/mob.ts';
import type { MobPulls, PullTable } from '../schema/pull.ts';
import { LOOT_SECONDS, type Opponent, calculatePullDamage, calculateTravelSeconds } from './combat.ts';
import { KILLS } from './loot.ts';
import { findMedian, sumBy } from './statistics.ts';

/** The character that farms, and how it plays. */
interface FarmSettings {
  readonly damagePerSecond: number;
  /** How much damage the character can take in one pull. */
  readonly health: number;
  /** Yards a second between spawn points. */
  readonly travelSpeed: number;
  /** How many times an hour the player changes to another layer. */
  readonly layerSwaps: number;
}

/** Stand-ins for a mob whose health or spawn gap nobody knows. */
interface TypicalMobs {
  readonly findHealth: (rank: MobRank, level: number) => number;
  readonly spawnGap: number;
}

/** Everything that a farm is worked out from, apart from the mob. */
interface FarmContext {
  readonly settings: FarmSettings;
  readonly typical: TypicalMobs;
  readonly pulls: PullTable;
  /** What 100 kills of each mob earn, by mob ID. */
  readonly killValues: ReadonlyMap<number, KillValue>;
}

/** What the other mobs at a mob's spawn points cost and add. */
interface Company {
  /** Seconds a kill that go to the others. */
  readonly seconds: number;
  /** Copper a kill that the others add. */
  readonly copper: number;
  readonly spawnCount: number;
  /** Spawn points left out, because they pull more than the character can take. */
  readonly skippedCount: number;
}

/** What an hour of farming one mob earns. */
interface Farm {
  readonly mob: Mob;
  readonly value: KillValue;
  /** Its health, or a typical one. */
  readonly health: number;
  /** Seconds from one kill to the next. */
  readonly secondsPerKill: number;
  /** The most kills an hour that its spawns allow, or 0 when nobody knows where it is. */
  readonly killLimit: number;
  readonly killsPerHour: number;
  readonly copperPerHour: number;
  readonly company: Company;
}

/** How fast a farm goes. */
type Pace = Pick<Farm, 'secondsPerKill' | 'killLimit'>;

/** Spawn points where the same mobs come along. */
interface PullSpot {
  readonly spawnCount: number;
  readonly damage: number;
  readonly seconds: number;
  readonly copper: number;
}

const HOUR = 3600;
const DEFAULT_LAYER_SWAPS = 10;
const LAYER_SWAP_CHOICES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 8, DEFAULT_LAYER_SWAPS];
/** Instances that a player can enter in an hour. */
const INSTANCES_PER_HOUR = 5;
const RAID_LOCKOUT_HOURS = 168;
const SHORT_LOCKOUT_HOURS = 72;
const SHORT_LOCKOUT_RAIDS: ReadonlySet<string> = new Set(["Zul'Gurub", "Ruins of Ahn'Qiraj"]);
/** The usual open-world respawn, for a mob without a known one. */
const USUAL_RESPAWN_SECONDS = 300;
/** The median respawn of open-world rares, 12.5 hours. */
const RARE_RESPAWN_SECONDS = 45_000;
/** The mobs that come along are back after about this long. */
const COMPANY_RESPAWN_SECONDS = 300;
const USUAL_SPAWN_GAP = 30;
const NO_COMPANY: Company = { seconds: 0, copper: 0, spawnCount: 0, skippedCount: 0 };
const NO_VALUE: KillValue = { total: 0, fromAuctions: 0, topDrops: [] };

/** Whether a mob is up once at a time, whichever of its spawn points it picks. */
const isUnique = (rank: MobRank): boolean => rank === 'rareElite' || rank === 'boss' || rank === 'rare';

/** The respawn that a mob without a known one is counted with. */
const assumeRespawnSeconds = (rank: MobRank): number => (isUnique(rank) ? RARE_RESPAWN_SECONDS : USUAL_RESPAWN_SECONDS);

const findLockoutHours = (raid: string): number => (SHORT_LOCKOUT_RAIDS.has(raid) ? SHORT_LOCKOUT_HOURS : RAID_LOCKOUT_HOURS);

/** The median health and spawn gap of the mobs that have one, by rank and level. */
const learnTypicalMobs = (mobs: readonly Mob[]): TypicalMobs => {
  const known = Map.groupBy(mobs.filter((mob) => mob.health !== null), (mob) => `${mob.rank} ${mob.levels.high}`);
  const medians = new Map([...known].map(([key, alike]) => [key, findMedian(alike.flatMap((mob) => mob.health ?? []))]));
  const findHealth = (rank: MobRank, level: number): number => medians.get(`${rank} ${level}`) ?? medians.get(`normal ${level}`) ?? 42 * Math.max(1, level) + 40;
  return { findHealth, spawnGap: findMedian(mobs.flatMap((mob) => mob.spawnGap ?? [])) || USUAL_SPAWN_GAP };
};

const countSpawnsUp = (mob: Mob): number => (isUnique(mob.rank) ? Math.min(mob.spawnsUp, 1) : mob.spawnsUp);

const hasLayers = (kind: PlaceKind): boolean => kind === 'world' || kind === 'town';

/**
 * Whether a mob isn't there most of the time, because it comes with an event or someone has to summon it. The fights of a
 * dungeon or a raid bring some of its mobs out on every run, so those don't count.
 */
const isUsuallyAway = ({ isEventOnly, isSummoned, placeKind }: Pick<Mob, 'isEventOnly' | 'isSummoned' | 'placeKind'>): boolean => isEventOnly || (isSummoned && hasLayers(placeKind));

/**
 * The most kills an hour that a mob's spawns allow. A layer swap finds that layer's mobs, but only as many as have
 * respawned in the hour since: a rare that takes 12 hours gives a swap a twelfth of a kill.
 */
const calculateKillLimit = (mob: Mob, layerSwaps: number): number => {
  const spawnsUp = countSpawnsUp(mob);
  if (spawnsUp === 0 || mob.levels.high === 0) return 0;
  if (mob.placeKind === 'dungeon') return spawnsUp * INSTANCES_PER_HOUR;
  if (mob.placeKind === 'raid') return spawnsUp / findLockoutHours(mob.place);
  const respawnSeconds = mob.respawnSeconds ?? assumeRespawnSeconds(mob.rank);
  const respawned = (spawnsUp * HOUR) / respawnSeconds;
  return hasLayers(mob.placeKind) ? respawned + Math.min(spawnsUp, respawned) * layerSwaps : respawned;
};

/** Yards to the nearest spawn that is up. With only some of them up, that grows with the square root. */
const findSpawnGap = (mob: Mob, typicalGap: number): number => {
  if (mob.spawnCount <= 1) return 0;
  return (mob.spawnGap ?? typicalGap) * Math.sqrt(Math.max(1, mob.spawnCount / Math.max(countSpawnsUp(mob), 1)));
};

const countKills = ({ secondsPerKill, killLimit }: Pace): number => Math.min(HOUR / secondsPerKill, killLimit);

/** Every spawn point of a mob, grouped by what comes along there. */
const listSpots = (self: Opponent, pulls: MobPulls | undefined, { settings, pulls: { fighters }, killValues }: FarmContext): PullSpot[] => {
  const { spawnCount = 0, crowded = [] } = pulls ?? {};
  const alone = Math.max(0, spawnCount - sumBy(crowded, (spawns) => spawns.spawnCount)) || (spawnCount > 0 ? 0 : 1);
  return [...crowded, { spawnCount: alone, joiners: [] }].filter((spawns) => spawns.spawnCount > 0).map((spawns) => {
    const others = spawns.joiners.flatMap(({ mobId, count }) => {
      const fighter = fighters.get(mobId);
      return fighter ? Array.from({ length: count }, () => ({ ...fighter, mobId })) : [];
    });
    return {
      spawnCount: spawns.spawnCount,
      damage: calculatePullDamage([self, ...others], settings.damagePerSecond),
      seconds: sumBy(others, (other) => other.health / settings.damagePerSecond + LOOT_SECONDS),
      copper: sumBy(others, (other) => (killValues.get(other.mobId)?.total ?? 0) / KILLS),
    };
  });
};

/**
 * Counts the other mobs at a mob's spawn points. A spawn point that pulls more than the character can take is left out
 * while the mob has safer ones, and never because of the mob itself: with no safe one, they all count. The others' time
 * always comes off this mob's kills. Their loot counts too, but it never lifts the gold above what the mob would earn with
 * nothing else there, because another mob's loot doesn't make this one a better farm.
 */
const addCompany = (farm: Farm, spawnGap: number, context: FarmContext): Farm => {
  const { mob, value, health } = farm;
  const { settings, pulls } = context;
  const self = { health, damagePerSecond: mob.damagePerSecond };
  const spots = listSpots(self, pulls.pulls.get(mob.id), context);
  const mostDamage = Math.max(calculatePullDamage([self], settings.damagePerSecond), settings.health);
  const safe = spots.filter((spot) => spot.damage <= mostDamage);
  const farmed = safe.length > 0 ? safe : spots;
  const spawnCount = pulls.pulls.get(mob.id)?.spawnCount ?? 0;
  const farmedCount = sumBy(farmed, (spot) => spot.spawnCount);
  const share = farmedCount / (spawnCount || 1);

  const travelSeconds = calculateTravelSeconds(spawnGap / Math.sqrt(share), settings.travelSpeed);
  const alone = { secondsPerKill: health / settings.damagePerSecond + travelSeconds + LOOT_SECONDS, killLimit: farm.killLimit * share };
  const lapSeconds = (mob.spawnCount * share * HOUR) / countKills(alone);
  const shareBack = mob.spawnCount > 0 ? Math.min(1, lapSeconds / COMPANY_RESPAWN_SECONDS) : 1;
  const seconds = (shareBack * sumBy(farmed, (spot) => spot.spawnCount * spot.seconds)) / farmedCount;
  const copper = (shareBack * sumBy(farmed, (spot) => spot.spawnCount * spot.copper)) / farmedCount;
  const together = { ...alone, secondsPerKill: alone.secondsPerKill + seconds };
  const copperPerKill = value.total / KILLS;
  return {
    ...farm,
    ...together,
    killsPerHour: countKills(together),
    copperPerHour: Math.min((copperPerKill + copper) * countKills(together), copperPerKill * countKills(alone)),
    company: {
      seconds,
      copper,
      spawnCount,
      skippedCount: (spawnCount || 1) - sumBy(safe, (spot) => spot.spawnCount),
    },
  };
};

/** What an hour of farming a mob earns. */
const calculateFarm = (mob: Mob, context: FarmContext): Farm => {
  const { settings, typical, killValues } = context;
  const value = killValues.get(mob.id) ?? NO_VALUE;
  const health = mob.health ?? typical.findHealth(mob.rank, mob.levels.high);
  const spawnGap = findSpawnGap(mob, typical.spawnGap);
  const secondsPerKill = health / settings.damagePerSecond + calculateTravelSeconds(spawnGap, settings.travelSpeed) + LOOT_SECONDS;
  const pace = { secondsPerKill, killLimit: calculateKillLimit(mob, settings.layerSwaps) };
  const killsPerHour = countKills(pace);
  const farm = { mob, value, health, ...pace, killsPerHour, copperPerHour: (value.total / KILLS) * killsPerHour, company: NO_COMPANY };
  // Dungeons and raids are fought in a group, so nothing there is a pull for one character.
  return mob.placeKind === 'world' && pace.killLimit > 0 ? addCompany(farm, spawnGap, context) : farm;
};

export { DEFAULT_LAYER_SWAPS, HOUR, INSTANCES_PER_HOUR, LAYER_SWAP_CHOICES, assumeRespawnSeconds, calculateFarm, findLockoutHours, isUsuallyAway, learnTypicalMobs };
export type { Company, Farm, FarmContext, FarmSettings, TypicalMobs };
