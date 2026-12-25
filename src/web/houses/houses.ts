// The auction houses to choose from.
import type { Faction, House } from '../../schema/market.ts';

/** What a player chooses an auction house by. */
type HouseChoice = Pick<House, 'region' | 'ruleset' | 'faction'>;

/** An auction house as the header shows it. */
type HouseOption = HouseChoice & Pick<House, 'key'>;

const FACTION_NAMES: Readonly<Record<Faction, string>> = { alliance: 'Alliance', horde: 'Horde', neutral: 'Blackwater' };

/** Blizzard's IDs of the auction houses, which are the same in every region. */
const HOUSE_IDS: readonly (readonly [id: number, faction: Faction, ruleset: string])[] = [
  [110, 'alliance', 'PvP'],
  [111, 'alliance', 'Normal'],
  [113, 'horde', 'PvP'],
  [114, 'horde', 'Normal'],
  [116, 'neutral', 'PvP'],
  [117, 'neutral', 'Normal'],
  [119, 'alliance', 'Roleplay'],
  [120, 'horde', 'Roleplay'],
  [121, 'neutral', 'Roleplay'],
  [123, 'alliance', 'Roleplay PvP'],
  [124, 'horde', 'Roleplay PvP'],
  [125, 'neutral', 'Roleplay PvP'],
];

/** What the header shows until the list with the houses that have data is here. */
const EXPECTED_HOUSES: readonly HouseOption[] = ['eu', 'us'].flatMap((region) =>
  HOUSE_IDS.map(([id, faction, ruleset]) => ({ key: `${region}-${id}`, region, ruleset, faction })),
);

/** The house with this key, or the first one when there is none. */
const findHouse = <Option extends HouseOption>(houses: readonly Option[], key: string | null): Option | undefined =>
  houses.find((house) => house.key === key) ?? houses[0];

/** The house that a change of region, ruleset, or faction leads to: the closest one when none has exactly that. */
const switchHouse = (houses: readonly HouseOption[], current: HouseChoice, change: Partial<HouseChoice>): HouseOption | undefined => {
  const wanted = { ...current, ...change };
  const inRegion = houses.filter(({ region }) => region === wanted.region);
  const ofFaction = inRegion.filter(({ faction }) => faction === wanted.faction);
  return (
    ofFaction.find(({ ruleset }) => ruleset === wanted.ruleset) ??
    ofFaction.find(({ ruleset }) => ruleset === 'PvP') ??
    ofFaction[0] ??
    inRegion[0]
  );
};

/** An auction house in words, such as `EU PvP Alliance`. */
const describeHouse = ({ region, ruleset, faction }: HouseChoice): string => `${region.toUpperCase()} ${ruleset} ${FACTION_NAMES[faction]}`;

export { EXPECTED_HOUSES, FACTION_NAMES, describeHouse, findHouse, switchHouse };
export type { HouseChoice, HouseOption };
