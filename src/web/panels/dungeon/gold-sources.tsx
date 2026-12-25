import type { DungeonFarm, RunGold } from '../../../domain/dungeon.ts';
import { Money } from '../../components/money/money.tsx';
import parts from '../parts/parts.module.css';
import classes from './dungeon.module.css';

/** Props of {@link GoldSources}. */
interface GoldSourcesProps {
  readonly farm: DungeonFarm;
}

/** A part of a run's gold. */
interface GoldSource {
  readonly key: keyof RunGold;
  readonly name: string;
  readonly color: string;
}

const SOURCES: readonly GoldSource[] = [
  { key: 'trash', name: 'Trash items', color: '#8a94a6' },
  { key: 'bosses', name: 'Boss items', color: '#e9b949' },
  { key: 'coin', name: 'Coin', color: '#c9a227' },
  { key: 'chests', name: 'Chests & crates', color: '#7aa2f7' },
  { key: 'groundLoot', name: 'Ground loot', color: '#9ece6a' },
  { key: 'gathering', name: 'Gathering', color: '#bb9af7' },
  { key: 'reals', name: 'Undermine Reals', color: '#2ac3a2' },
];

/** Where the gold of a run comes from, as one bar and in numbers. */
const GoldSources = ({ farm: { gold, copperPerRun, groupSize } }: GoldSourcesProps) => {
  const sources = SOURCES.filter(({ key }) => gold[key] > 0);
  return (
    <>
      <h3 className={parts.heading}>Where the gold comes from</h3>
      <div className={classes.bar}>
        {sources.map(({ key, color }) => <div key={key} style={{ width: `${(gold[key] / copperPerRun) * 100}%`, background: color }} />)}
      </div>
      <div className={classes.key}>
        {sources.map(({ key, name, color }) => <span key={key}><b style={{ color }}>●</b> {name} <Money amount={gold[key] / groupSize} /></span>)}
      </div>
    </>
  );
};

export { GoldSources };
