import { Money } from '../../components/money/money.tsx';
import { Segments } from '../../components/segments/segments.tsx';
import { describeDungeon, describeRun } from '../../dungeons/texts.ts';
import { useDungeons } from '../../providers/dungeons.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { createSlug } from '../../text/search.ts';
import { formatDuration } from '../../text/time.ts';
import { Figure, Figures } from '../parts/figures.tsx';
import { PanelHead } from '../parts/panel-head.tsx';
import parts from '../parts/parts.module.css';
import { BossTable } from './boss-table.tsx';
import { DropPools } from './drop-pools.tsx';
import classes from './dungeon.module.css';
import { GoldSources } from './gold-sources.tsx';
import { ObjectTables } from './object-tables.tsx';

/** Props of {@link DungeonPanel}. */
interface DungeonPanelProps {
  /** Its name as it stands in the address, such as `the-stockade`. */
  readonly name: string;
}

const RUNS = [{ value: 'boss', label: 'Boss Run' }, { value: 'full', label: 'Full Clear' }] as const;

/** Everything about a run of one dungeon: what it earns, its bosses, and its loot. */
const DungeonPanel = ({ name }: DungeonPanelProps) => {
  const { farms, context: { settings } } = useDungeons();
  const { changeSettings } = useSettings();
  const farm = farms.find((candidate) => createSlug(candidate.name) === name);
  if (!farm) return <p className={parts.loading}>There is no dungeon with this name.</p>;
  return (
    <>
      <PanelHead title={farm.name} details={describeDungeon(farm)} />
      <Segments className={classes.run} label="Run" segments={RUNS} value={settings.isBossRun ? 'boss' : 'full'} onChange={(dungeonRun) => changeSettings({ dungeonRun })} />
      <Figures isRow>
        <Figure label="gold per hour"><Money amount={farm.copperPerHour} /></Figure>
        <Figure label="gold per run"><Money amount={farm.copperPerRun / farm.groupSize} /></Figure>
        <Figure label="per run">{formatDuration(farm.secondsPerRun)}</Figure>
      </Figures>
      <GoldSources farm={farm} />
      <BossTable farm={farm} />
      <DropPools farm={farm} />
      <ObjectTables farm={farm} />
      <p className={parts.note}>{describeRun(farm, settings)}</p>
    </>
  );
};

export { DungeonPanel };
