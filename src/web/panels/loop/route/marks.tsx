// What stands on the map of a loop.
import type { Profession } from '../../../../schema/gathering.ts';
import type { LoopMap } from '../../../gathering/map/loop-map.ts';
import type { LoopSpot } from '../../../gathering/map/route.ts';
import { PERCENT } from '../../../gathering/map/view.ts';
import { useStored } from '../../../providers/store.ts';
import classes from './route.module.css';

/** Props of {@link RiderMark}. */
interface RiderMarkProps {
  readonly map: LoopMap;
}

/** Props of {@link SpotMark}. */
interface SpotMarkProps extends RiderMarkProps {
  readonly spot: LoopSpot;
  readonly profession: Profession;
}

const LeafIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M13.5 2.5C7 2.5 3 5.5 3 10c0 1.2.4 2.3 1 3.1L2.6 14.5l.9.9 1.4-1.4c.8.6 1.9 1 3.1 1 4.5 0 6.5-4.5 5.5-12.5z" />
    <path d="M4.5 13.5C6.5 10 9 7.5 11.5 5.5" fill="none" stroke="#0e1a10" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);

const PickIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2.5 6.2C5 3 9.6 2.2 13.4 3.4 10.7 3.6 8.4 4.5 6.6 6L13 12.4 11.6 13.8 5.2 7.4C4.2 8.6 3.6 9.6 3.2 10.9 2.4 9.4 2.1 7.7 2.5 6.2z" />
  </svg>
);

/** A spot where something can grow. The one that the rider gets to next is ringed. */
const SpotMark = ({ map, spot: { site, x, y, isInSight, title }, profession }: SpotMarkProps) => {
  const isNext = useStored(map.status, ({ nextSite }) => nextSite === site);
  return (
    <span
      className={[classes.spot, !isInSight && classes.leftOut, isNext && classes.next].filter(Boolean).join(' ')}
      style={{ left: `${x}%`, top: `${y}%` }}
      title={title}
    >
      {profession === 'herbalism' ? <LeafIcon /> : <PickIcon />}
    </span>
  );
};

/** The arrow that rides the loop. */
const RiderMark = ({ map: { status } }: RiderMarkProps) => {
  const { x, y, angle } = useStored(status, ({ rider }) => rider);
  const zoom = useStored(status, ({ view }) => view.zoom);
  return (
    <span className={classes.rider} style={{ left: `${x / PERCENT}%`, top: `${y / PERCENT}%`, transform: `rotate(${angle.toFixed(0)}deg) scale(${1 / zoom})` }}>
      <svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="M10,0 L-7,7.5 L-3.5,0 L-7,-7.5 Z" /></svg>
    </span>
  );
};

export { RiderMark, SpotMark };
