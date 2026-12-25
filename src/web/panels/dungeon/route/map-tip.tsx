import { Money } from '../../../components/money/money.tsx';
import type { RouteMap } from '../../../dungeons/route/route-map.ts';
import { useStored } from '../../../providers/store.ts';
import { formatStopwatch } from '../../../text/time.ts';
import classes from './route.module.css';

/** Props of {@link MapTip}. */
interface MapTipProps {
  readonly map: RouteMap;
  readonly groupSize: number;
}

/** Pixels between the pointer and the note. */
const GAP = 16;
/** Pixels between the note and the edges of the map. */
const EDGE = 5;

const limitTo = (start: number, size: number, room: number): string => `${Math.max(EDGE, Math.min(start + GAP, room - size - EDGE))}px`;

/** Says what the pointer is on, right beside it. */
const MapTip = ({ map, groupSize }: MapTipProps) => {
  const tip = useStored(map.status, (status) => status.tip);
  if (!tip) return null;
  const pull = tip.pull === null ? null : map.route.pulls[tip.pull];
  const place = (note: HTMLElement | null) => {
    const frame = note?.offsetParent;
    if (!note || !frame) return;
    note.style.left = limitTo(tip.x, note.offsetWidth, frame.clientWidth);
    note.style.top = limitTo(tip.y, note.offsetHeight, frame.clientHeight);
  };
  return (
    <div ref={place} className={classes.tip}>
      <b>{tip.title}</b>
      <span>{tip.text}</span>
      {pull && <small><Money amount={pull.copper / groupSize} /> · {formatStopwatch(pull.seconds)}</small>}
    </div>
  );
};

export { MapTip };
