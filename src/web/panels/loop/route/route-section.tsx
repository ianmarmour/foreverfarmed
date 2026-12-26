import { useMemo } from 'react';
import type { GatherLoop } from '../../../../domain/loop.ts';
import type { Profession } from '../../../../schema/gathering.ts';
import { Playback } from '../../../components/playback/playback.tsx';
import { type LoopMap, createLoopMap } from '../../../gathering/map/loop-map.ts';
import { createLoopRoute } from '../../../gathering/map/route.ts';
import { useLoopPaths, useNodes, useZoneMaps } from '../../../providers/catalog.ts';
import { useNames } from '../../../providers/shared-data.tsx';
import { useStored } from '../../../providers/store.ts';
import { formatStopwatch } from '../../../text/time.ts';
import { RouteView } from './route-view.tsx';
import classes from './route.module.css';

/** Props of {@link RouteSection}. */
interface RouteSectionProps {
  readonly loop: GatherLoop;
  readonly profession: Profession;
}

/** Props of {@link LapPlayback}. */
interface LapPlaybackProps {
  readonly map: LoopMap;
}

/** A space as wide as a digit. */
const DIGIT_SPACE = '\u2007';

const useLoopMap = ({ zoneId, loopIndex }: GatherLoop, profession: Profession): LoopMap | null => {
  const path = useLoopPaths(profession, zoneId)[loopIndex];
  const { types, zones } = useNodes();
  const zone = zones.get(zoneId);
  const { findItemName } = useNames();
  return useMemo(
    () => (path && zone ? createLoopMap(createLoopRoute({ path, zone, types, profession, findItemName })) : null),
    [path, zone, types, profession, findItemName],
  );
};

/** Plays a lap of the loop. */
const LapPlayback = ({ map }: LapPlaybackProps) => {
  const time = useStored(map.status, (status) => status.time);
  const isPlaying = useStored(map.status, (status) => status.isPlaying);
  const { end } = map.route;
  const total = formatStopwatch(end);
  return (
    <Playback
      noun="lap"
      isRestartLast
      isPlaying={isPlaying}
      progress={end > 0 ? time / end : 0}
      onPlay={map.play}
      onPause={map.pause}
      onRestart={map.restart}
      onSeek={(progress) => map.seek(progress * end)}
    >
      {/* The time is always as wide as at the end, so that nothing beside it moves. */}
      {formatStopwatch(time).padStart(total.length, DIGIT_SPACE)} / {total}
    </Playback>
  );
};

/** Holds the place of the map while it loads. */
const RoutePlaceholder = () => <div className={`${classes.map} ${classes.placeholder}`} />;

/** A loop on the map of its zone, with a rider that plays it through. */
const RouteSection = ({ loop, profession }: RouteSectionProps) => {
  const map = useLoopMap(loop, profession);
  const zoneMap = useZoneMaps().get(loop.zoneId);
  if (!map || !zoneMap) return null;
  return (
    <>
      <RouteView map={map} profession={profession} zoneMap={zoneMap} />
      <LapPlayback map={map} />
    </>
  );
};

export { RoutePlaceholder, RouteSection };
