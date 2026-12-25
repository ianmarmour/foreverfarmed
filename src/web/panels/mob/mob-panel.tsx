import { CatchBoundary } from '@tanstack/react-router';
import { RankBadge } from '../../components/badge/rank-badge.tsx';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import { Nothing, getResetKey } from '../../layout/problem/problem.tsx';
import { describeMob } from '../../mobs/texts.ts';
import { useFarms } from '../../providers/farms.tsx';
import { useNames } from '../../providers/language.tsx';
import { formatRate } from '../../text/numbers.ts';
import { Figure, Figures } from '../parts/figures.tsx';
import { PanelHead } from '../parts/panel-head.tsx';
import classes from '../parts/parts.module.css';
import { WhenReady } from '../parts/when-ready.tsx';
import { WowheadLink } from '../parts/wowhead-link.tsx';
import { LootSection } from './loot-section.tsx';
import { PullNote } from './pull-note.tsx';
import { SpawnMap } from './spawn-map.tsx';

/** Props of {@link MobPanel}. */
interface MobPanelProps {
  readonly mobId: number;
}

/** Everything about one mob: what it earns, where it stands, and its whole loot table. */
const MobPanel = ({ mobId }: MobPanelProps) => {
  const farm = useFarms().find(({ mob }) => mob.id === mobId);
  const names = useNames();
  if (!farm) return <p className={classes.loading}>There is no mob with this number.</p>;
  const { mob, killLimit, killsPerHour, copperPerHour } = farm;
  return (
    <>
      <PanelHead title={<>{names.findMobName(mob)}<RankBadge rank={mob.rank} /></>} details={describeMob(mob, names)} />
      <Figures>
        <Figure label="gold per hour"><Money amount={killLimit > 0 ? copperPerHour : null} /></Figure>
        <Figure label="kills per hour">{killLimit > 0 ? formatRate(killsPerHour) : <Dash />}</Figure>
      </Figures>
      <PullNote farm={farm} />
      <CatchBoundary getResetKey={getResetKey} errorComponent={Nothing}>
        <WhenReady><SpawnMap mobId={mobId} /></WhenReady>
      </CatchBoundary>
      <LootSection farm={farm} />
      <WowheadLink kind="npc" id={mobId} />
    </>
  );
};

export { MobPanel };
