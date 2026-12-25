import { CatchBoundary } from '@tanstack/react-router';
import { useDeferredValue, useState } from 'react';
import { Segments } from '../../components/segments/segments.tsx';
import { WhenReady } from '../../components/when-ready/when-ready.tsx';
import { getResetKey } from '../../layout/problem/problem.tsx';
import type { MobFarm } from '../../mobs/farms.ts';
import type { LootOrder } from '../../mobs/loot.ts';
import parts from '../parts/parts.module.css';
import classes from './loot.module.css';
import { LootTables } from './loot-tables.tsx';

/** Props of {@link LootSection}. */
interface LootSectionProps {
  readonly farm: MobFarm;
  readonly isRevisit: boolean;
}

const ORDERS = [{ value: 'value', label: 'By value' }, { value: 'chance', label: 'By chance' }] as const;

const MissingLoot = () => <p className={parts.note}>Couldn't load the loot table. Try again in a minute.</p>;

/** Everything that a mob drops, to filter and to sort. */
const LootSection = ({ farm, isRevisit }: LootSectionProps) => {
  const [order, setOrder] = useState<LootOrder>('value');
  const [text, setText] = useState('');
  const filter = useDeferredValue(text.trim());
  return (
    <>
      <h3 className={parts.heading}>
        Loot Table
        <span className={classes.tools}>
          <input type="search" placeholder="Filter items…" aria-label="Filter items" value={text} onChange={(event) => setText(event.currentTarget.value)} />
          <Segments label="Order" segments={ORDERS} value={order} onChange={setOrder} />
        </span>
      </h3>
      <CatchBoundary getResetKey={getResetKey} errorComponent={MissingLoot}>
        <WhenReady isReady={isRevisit} fallback={<div className={parts.loading}>Loading every item this mob drops…</div>}>
          <LootTables farm={farm} order={order} filter={filter} />
        </WhenReady>
      </CatchBoundary>
    </>
  );
};

export { LootSection };
