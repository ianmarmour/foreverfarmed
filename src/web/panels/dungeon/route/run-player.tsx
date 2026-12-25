import { sumBy } from '../../../../domain/statistics.ts';
import { Money } from '../../../components/money/money.tsx';
import { Playback } from '../../../components/playback/playback.tsx';
import type { RouteMap } from '../../../dungeons/route/route-map.ts';
import { countDone } from '../../../dungeons/route/timeline.ts';
import { useStored } from '../../../providers/store.ts';
import { formatStopwatch } from '../../../text/time.ts';
import { MapButtons } from './map-buttons.tsx';
import { MapTip } from './map-tip.tsx';
import classes from './route.module.css';

/** Props of {@link RunPlayer} and {@link RunPlayback}. */
interface RunPlayerProps {
  readonly map: RouteMap;
  readonly groupSize: number;
}

/** Plays the run, and shows what it has earned so far. */
const RunPlayback = ({ map, groupSize }: RunPlayerProps) => {
  const time = useStored(map.status, (status) => status.time);
  const isPlaying = useStored(map.status, (status) => status.isPlaying);
  const { timeline, route: { pulls } } = map;
  const copper = sumBy(pulls.slice(0, countDone(timeline, time)), (pull) => pull.copper);
  return (
    <Playback
      noun="run"
      isPlaying={isPlaying}
      progress={timeline.end > 0 ? time / timeline.end : 0}
      onPlay={map.play}
      onPause={map.pause}
      onRestart={map.restart}
      onSeek={(progress) => map.seek(progress * timeline.end)}
    >
      <span className={classes.earned}>{formatStopwatch(time)} · <b><Money amount={copper / groupSize} /></b></span>
    </Playback>
  );
};

/** The map of a run with its buttons. A full clear has no way to play. */
const RunPlayer = ({ map, groupSize }: RunPlayerProps) => (
  <div className={classes.player}>
    <div className={classes.map}>
      <div ref={map.mount} className={classes.canvases} />
      <MapButtons map={map} />
      <MapTip map={map} groupSize={groupSize} />
    </div>
    {!map.route.isFullClear && <RunPlayback map={map} groupSize={groupSize} />}
  </div>
);

export { RunPlayer };
