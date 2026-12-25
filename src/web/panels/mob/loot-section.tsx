import { CatchBoundary } from '@tanstack/react-router';
import { getResetKey } from '../../layout/problem/problem.tsx';
import type { MobFarm } from '../../mobs/farms.ts';
import { LootTools, useLootChoice } from '../parts/loot-tools.tsx';
import parts from '../parts/parts.module.css';
import { WhenReady } from '../parts/when-ready.tsx';
import { LootTables } from './loot-tables.tsx';

/** Props of {@link LootSection}. */
interface LootSectionProps {
  readonly farm: MobFarm;
}

const MissingLoot = () => <p className={parts.note}>Couldn't load the loot table. Try again in a minute.</p>;

/** Everything that a mob drops, to filter and to sort. */
const LootSection = ({ farm }: LootSectionProps) => {
  const choice = useLootChoice();
  return (
    <>
      <h3 className={parts.heading}>Loot Table<LootTools choice={choice} /></h3>
      <CatchBoundary getResetKey={getResetKey} errorComponent={MissingLoot}>
        <WhenReady fallback={<div className={parts.loading}>Loading every item this mob drops…</div>}>
          <LootTables farm={farm} order={choice.order} filter={choice.filter} />
        </WhenReady>
      </CatchBoundary>
    </>
  );
};

export { LootSection };
