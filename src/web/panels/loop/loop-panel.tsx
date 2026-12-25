import { CatchBoundary } from '@tanstack/react-router';
import type { Profession } from '../../../schema/gathering.ts';
import { Money } from '../../components/money/money.tsx';
import { findAmounts } from '../../gathering/loops.ts';
import { describeAmounts, describeLoop, describeSkill, formatAmount, formatExactLap } from '../../gathering/texts.ts';
import { WORDS } from '../../gathering/words.ts';
import { describeHouse } from '../../houses/houses.ts';
import { getResetKey } from '../../layout/problem/problem.tsx';
import { useLoops } from '../../providers/gathering.tsx';
import { useMarket } from '../../providers/market.tsx';
import { createSlug } from '../../text/search.ts';
import { Figure, Figures } from '../parts/figures.tsx';
import { PanelHead } from '../parts/panel-head.tsx';
import parts from '../parts/parts.module.css';
import { WhenReady } from '../parts/when-ready.tsx';
import { LoopItems } from './loop-items.tsx';
import { RoutePlaceholder, RouteSection } from './route/route-section.tsx';

/** Props of {@link LoopPanel}. */
interface LoopPanelProps {
  readonly profession: Profession;
  /** The name of its zone as it stands in the address, such as `blasted-lands`. */
  readonly name: string;
}

const MissingMap = () => <p className={parts.note}>Couldn't load the map. Try again in a minute.</p>;

/** Everything about the loop of one zone: what it earns, its line on the map, and what it gives. */
const LoopPanel = ({ profession, name }: LoopPanelProps) => {
  const { index, settings, loops } = useLoops(profession);
  const { house } = useMarket();
  const loop = loops.find((candidate) => createSlug(candidate.name) === name);
  if (!loop) return <p className={parts.loading}>There is no loop here with your settings.</p>;
  const amounts = findAmounts(loop, index);
  const [roll] = amounts.values();
  return (
    <>
      <PanelHead title={loop.name} details={`${describeSkill(settings)} · ${describeHouse(house)}`} />
      <Figures>
        <Figure label="gold per hour"><Money amount={loop.copperPerHour} /></Figure>
        <Figure label={`${WORDS[profession].nodes} per loop`}>{formatAmount(loop.hour.nodesPerLap)}</Figure>
        <Figure label="per loop">{formatExactLap(loop.hour.lapSeconds)}</Figure>
      </Figures>
      <h3 className={parts.heading}>Route</h3>
      <CatchBoundary getResetKey={getResetKey} errorComponent={MissingMap}>
        <WhenReady fallback={<RoutePlaceholder />}><RouteSection loop={loop} profession={profession} /></WhenReady>
      </CatchBoundary>
      <LoopItems loop={loop} profession={profession} amounts={amounts} />
      {roll && <p className={parts.note}>{describeAmounts(roll)}</p>}
      <p className={parts.note}>{describeLoop(loop, settings, index.sight)}</p>
    </>
  );
};

export { LoopPanel };
