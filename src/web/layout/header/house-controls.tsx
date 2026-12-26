import { useSuspenseQuery } from '@tanstack/react-query';
import { CatchBoundary } from '@tanstack/react-router';
import { Suspense } from 'react';
import type { Faction } from '../../../schema/market.ts';
import { Dropdown } from '../../components/dropdown/dropdown.tsx';
import { type Segment, Segments } from '../../components/segments/segments.tsx';
import { metaQuery } from '../../files/data.ts';
import { EXPECTED_HOUSES, FACTION_NAMES, type HouseChoice, type HouseOption, findHouse, switchHouse } from '../../houses/houses.ts';
import { useSettings } from '../../providers/settings.tsx';
import { getResetKey } from '../problem/problem.tsx';

/** Props of {@link HouseSwitches}. */
interface HouseSwitchesProps {
  readonly houses: readonly HouseOption[];
}

const FACTIONS: readonly Segment<Faction>[] = [
  { value: 'alliance', label: FACTION_NAMES.alliance, color: '#8db8ff' },
  { value: 'horde', label: FACTION_NAMES.horde, color: '#ff8a7a' },
  { value: 'neutral', label: FACTION_NAMES.neutral, color: '#f2cd7a' },
];

const listUnique = (texts: readonly string[]): readonly string[] => [...new Set(texts)];

const HouseSwitches = ({ houses }: HouseSwitchesProps) => {
  const { settings, changeSettings } = useSettings();
  const house = findHouse(houses, settings.houseKey);
  if (!house) return null;
  const nearby = houses.filter(({ region }) => region === house.region);
  const change = (choice: Partial<HouseChoice>): void => {
    const next = switchHouse(houses, house, choice);
    if (next) changeSettings({ houseKey: next.key });
  };
  const regions = listUnique(houses.map(({ region }) => region)).map((region) => ({ value: region, label: region.toUpperCase() }));
  const rulesets = listUnique(nearby.map(({ ruleset }) => ruleset)).map((ruleset) => ({ value: ruleset, label: ruleset }));
  const factions = FACTIONS.filter(({ value }) => nearby.some(({ faction }) => faction === value));
  return (
    <>
      <Segments label="Region" segments={regions} value={house.region} onChange={(region) => change({ region })} />
      <Dropdown name="Ruleset" choices={rulesets} value={house.ruleset} onChange={(ruleset) => change({ ruleset })} />
      <Segments label="Faction" segments={factions} value={house.faction} onChange={(faction) => change({ faction })} />
    </>
  );
};

const LoadedHouseSwitches = () => <HouseSwitches houses={useSuspenseQuery(metaQuery).data.houses} />;
const ExpectedHouseSwitches = () => <HouseSwitches houses={EXPECTED_HOUSES} />;

/** Chooses the auction house by region, ruleset, and faction. */
const HouseControls = () => (
  <CatchBoundary getResetKey={getResetKey} errorComponent={ExpectedHouseSwitches}>
    <Suspense fallback={<ExpectedHouseSwitches />}><LoadedHouseSwitches /></Suspense>
  </CatchBoundary>
);

export { HouseControls };
