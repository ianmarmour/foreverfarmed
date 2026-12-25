import { type ReactNode, useMemo } from 'react';
import type { ZoneMap } from '../../../../schema/catalog.ts';
import type { Profession } from '../../../../schema/gathering.ts';
import type { LoopMap } from '../../../gathering/map/loop-map.ts';
import { LINE_UNITS, formatLine } from '../../../gathering/map/route.ts';
import { listDone } from '../../../gathering/map/rider.ts';
import { useStored } from '../../../providers/store.ts';
import { RiderMark, SpotMark } from './marks.tsx';
import classes from './route.module.css';

declare module 'react' {
  interface CSSProperties {
    /** How far the map of a loop is zoomed in. */
    '--zoom'?: number;
  }
}

/** Props of {@link DoneLine}. */
interface LoopMapProps {
  readonly map: LoopMap;
}

/** Props of {@link ZoomedMap}. */
interface ZoomedMapProps extends LoopMapProps {
  readonly children: ReactNode;
}

/** Props of {@link RouteView}. */
interface RouteViewProps extends LoopMapProps {
  readonly profession: Profession;
  readonly zoneMap: ZoneMap;
}

const ZOOM_STEP = 2;
/** From this zoom on, the spots that the loop leaves out have a picture too. */
const NEAR = 3;

/** Moves what is on the map as the player zooms and drags it. */
const ZoomedMap = ({ map, children }: ZoomedMapProps) => {
  const isGrabbed = useStored(map.status, (status) => status.isGrabbed);
  const { zoom, x, y } = useStored(map.status, (status) => status.view);
  return (
    <div ref={map.mount} className={`${classes.surface} ${isGrabbed ? classes.grabbed : ''}`}>
      <div className={`${classes.view} ${zoom >= NEAR ? classes.near : ''}`} style={{ transform: `scale(${zoom}) translate(${-x}%, ${-y}%)`, '--zoom': zoom }}>
        {children}
      </div>
    </div>
  );
};

/** The part of the lap that is over. */
const DoneLine = ({ map: { route, status } }: LoopMapProps) => {
  const time = useStored(status, (current) => current.time);
  return <polyline className={classes.done} points={formatLine(listDone(route.points, time))} />;
};

/** The map of a loop's zone, with its line, its spots, and the rider. */
const RouteView = ({ map, profession, zoneMap: { pictureId, name } }: RouteViewProps) => {
  const { points, spots } = map.route;
  const line = useMemo(() => formatLine(points), [points]);
  return (
    <div className={classes.map}>
      <ZoomedMap map={map}>
        <img src={`/data/maps/${pictureId}-hd.webp`} alt={`Map of ${name}`} draggable={false} />
        <canvas ref={map.mountMinimap} className={classes.minimap} />
        <svg className={classes.lines} viewBox={`0 0 ${LINE_UNITS} ${LINE_UNITS}`} preserveAspectRatio="none" aria-hidden="true">
          <polyline className={classes.shade} points={line} />
          <polyline className={classes.line} points={line} />
          <DoneLine map={map} />
        </svg>
        {spots.map((spot) => <SpotMark key={spot.site} map={map} spot={spot} profession={profession} />)}
        <RiderMark map={map} />
      </ZoomedMap>
      <div className={classes.zoom}>
        <button type="button" aria-label="Zoom in" onClick={() => map.zoom(ZOOM_STEP)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => map.zoom(1 / ZOOM_STEP)}>−</button>
      </div>
    </div>
  );
};

export { RouteView };
