import { Segments } from '../../../components/segments/segments.tsx';
import type { RouteMap } from '../../../dungeons/route/route-map.ts';
import { useStored } from '../../../providers/store.ts';
import classes from './route.module.css';

/** Props of {@link MapButtons}. */
interface MapButtonsProps {
  readonly map: RouteMap;
}

const CLOSER = 0.7;
const FARTHER = 1.43;

/** Chooses between the map from above and the 3D view. */
const ViewButtons = ({ map }: MapButtonsProps) => {
  const view = useStored(map.status, (status) => status.view);
  const floors = useStored(map.status, (status) => status.floors);
  const views = [{ value: 'map', label: 'Map' }, { value: '3d', label: floors === 'loading' ? '…' : '3D' }] as const;
  return (
    <div title={floors === 'missing' ? 'The 3D view needs WebGL' : undefined}>
      <Segments className={classes.views} label="View" segments={views} value={view} onChange={map.showView} />
    </div>
  );
};

/** Chooses the part of a map where the way passes over itself. The 3D view shows all of them. */
const PartButtons = ({ map }: MapButtonsProps) => {
  const view = useStored(map.status, (status) => status.view);
  const part = useStored(map.status, (status) => status.part);
  const { partStarts } = map.route;
  if (partStarts.length < 2 || view === '3d') return null;
  const parts = partStarts.map((_, index) => ({ value: String(index), label: String(index + 1) }));
  return (
    <div className={classes.parts}>
      <span>Part</span>
      <Segments className={classes.partButtons} label="Part of the run" segments={parts} value={String(part)} onChange={(value) => map.showPart(Number(value))} />
    </div>
  );
};

/** The buttons on the map. */
const MapButtons = ({ map }: MapButtonsProps) => (
  <>
    <ViewButtons map={map} />
    <PartButtons map={map} />
    <div className={classes.zoom}>
      <button type="button" aria-label="Zoom in" onClick={() => map.zoom(CLOSER)}>+</button>
      <button type="button" aria-label="Zoom out" onClick={() => map.zoom(FARTHER)}>−</button>
    </div>
  </>
);

export { MapButtons };
