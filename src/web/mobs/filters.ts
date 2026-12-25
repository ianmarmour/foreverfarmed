// The filters of the Grinding tab. A mob is shown when it matches any chosen filter of every group.
import { isUsuallyAway } from '../../domain/farm.ts';
import type { Mob, MobRank, PlaceKind } from '../../schema/mob.ts';
import type { MobFarm } from './farms.ts';

/** The heading that a filter stands under. */
type FilterGroup = 'Location' | 'Mob Type' | 'Mob Level' | 'Include' | 'Confidence';

/** One choice in the filter menu. */
interface MobFilter {
  readonly group: FilterGroup;
  readonly label: string;
  /** What its chip says, when that differs from the menu. */
  readonly chip?: string;
  /** Whether it has no chip, because it is on unless the player turns it off. */
  readonly isQuiet?: boolean;
  readonly matches: (farm: MobFarm) => boolean;
}

const isAtPlace = (kind: PlaceKind) => ({ mob }: MobFarm) => mob.placeKind === kind;
const hasRank = (...ranks: readonly MobRank[]) => ({ mob }: MobFarm) => ranks.includes(mob.rank);
const hasLevels = (low: number, high: number) => ({ mob: { levels } }: MobFarm) => levels.high >= low && levels.low <= high;
const isUncertain = ({ spike, slowSeller }: MobFarm): boolean => spike !== null || slowSeller !== null;
const matchAll = (): boolean => true;

const MOB_FILTERS = {
  world: { group: 'Location', label: 'Open world', matches: isAtPlace('world') },
  dungeon: { group: 'Location', label: 'Dungeons', matches: isAtPlace('dungeon') },
  raid: { group: 'Location', label: 'Raids', matches: isAtPlace('raid') },
  bg: { group: 'Location', label: 'Battlegrounds', matches: isAtPlace('battleground') },
  town: { group: 'Location', label: 'Towns & cities', matches: isAtPlace('town') },
  unknown: { group: 'Location', label: 'Unknown location', matches: isAtPlace('unknown') },
  normal: { group: 'Mob Type', label: 'Normal', matches: hasRank('normal') },
  elite: { group: 'Mob Type', label: 'Elite', matches: hasRank('elite') },
  rare: { group: 'Mob Type', label: 'Rare', matches: hasRank('rare', 'rareElite') },
  boss: { group: 'Mob Type', label: 'Boss', matches: hasRank('boss') },
  lv55: { group: 'Mob Level', label: 'Level 55+', matches: hasLevels(55, Infinity) },
  lv45: { group: 'Mob Level', label: 'Level 45–54', matches: hasLevels(45, 54) },
  lv35: { group: 'Mob Level', label: 'Level 35–44', matches: hasLevels(35, 44) },
  lv25: { group: 'Mob Level', label: 'Level 25–34', matches: hasLevels(25, 34) },
  lv1: { group: 'Mob Level', label: 'Under level 25', matches: hasLevels(0, 24) },
  // These add something to the board or to a mob's gold, so they match every mob.
  withFaction: { group: 'Include', label: 'Faction NPC', chip: 'Faction NPCs', matches: matchAll },
  withEvent: { group: 'Include', label: 'Event NPC', chip: 'Event NPCs', matches: matchAll },
  skin: { group: 'Include', label: 'Skinning', matches: matchAll },
  confHigh: { group: 'Confidence', label: 'High', isQuiet: true, matches: (farm) => !isUncertain(farm) },
  // Nothing is medium yet.
  confMed: { group: 'Confidence', label: 'Medium', isQuiet: true, matches: () => false },
  confLow: { group: 'Confidence', label: 'Low', chip: 'Low confidence', matches: isUncertain },
} as const satisfies Record<string, MobFilter>;

/** The name that a filter is saved under. */
type MobFilterId = keyof typeof MOB_FILTERS;

const isMobFilter = (id: string): id is MobFilterId => Object.hasOwn(MOB_FILTERS, id);

const MOB_FILTER_IDS: readonly MobFilterId[] = Object.keys(MOB_FILTERS).filter(isMobFilter);
/** What a new visitor sees: mobs that one player can farm. Elites take far longer to kill. */
const DEFAULT_MOB_FILTERS: ReadonlySet<MobFilterId> = new Set(['world', 'normal', 'confHigh', 'confMed']);

const findFilter = (id: MobFilterId): MobFilter => MOB_FILTERS[id];

/** Faction NPCs, which only the other faction can attack, and mobs of an event or that are summoned need a filter to show. */
const isIncluded = (mob: Mob, filters: ReadonlySet<MobFilterId>): boolean =>
  (!mob.isFactionNpc || filters.has('withFaction')) && (!isUsuallyAway(mob) || filters.has('withEvent'));

const filterMobs = (farms: readonly MobFarm[], filters: ReadonlySet<MobFilterId>): readonly MobFarm[] => {
  const groups = [...Map.groupBy([...filters].map(findFilter), ({ group }) => group).values()];
  return farms.filter((farm) => isIncluded(farm.mob, filters) && groups.every((group) => group.some(({ matches }) => matches(farm))));
};

export { DEFAULT_MOB_FILTERS, MOB_FILTER_IDS, filterMobs, findFilter, isMobFilter };
export type { FilterGroup, MobFilter, MobFilterId };
