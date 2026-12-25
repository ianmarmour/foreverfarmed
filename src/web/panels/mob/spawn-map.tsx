import { useState } from 'react';
import { Segments } from '../../components/segments/segments.tsx';
import { usePool, useZoneMaps } from '../../providers/catalog.ts';
import { formatCount } from '../../text/numbers.ts';
import parts from '../parts/parts.module.css';
import classes from './spawn-map.module.css';

/** Props of {@link SpawnMap}. */
interface SpawnMapProps {
  readonly mobId: number;
}

/** The maps of the zones where a mob stands, the one with the most spawn points first. */
const useSpawnZones = (mobId: number) => {
  const { spawnPoints } = usePool(mobId);
  const maps = useZoneMaps();
  return [...spawnPoints]
    .flatMap(([zoneId, points]) => {
      const map = maps.get(zoneId);
      return map ? [{ id: String(zoneId), map, points }] : [];
    })
    .toSorted((first, second) => second.points.length - first.points.length);
};

/** Where a mob stands, on the map of one zone at a time. */
const SpawnMap = ({ mobId }: SpawnMapProps) => {
  const zones = useSpawnZones(mobId);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const zone = zones.find(({ id }) => id === zoneId) ?? zones[0];
  if (!zone) return null;
  const segments = zones.map(({ id, map, points }) => ({ value: id, label: `${map.name} (${formatCount(points.length)})` }));
  return (
    <>
      <h3 className={parts.heading}>Spawn Locations</h3>
      {zones.length > 1 && <Segments className={classes.zones} label="Zone" segments={segments} value={zone.id} onChange={setZoneId} />}
      <div className={classes.map}>
        <img src={`/data/maps/${zone.map.pictureId}.webp`} alt={`Map of ${zone.map.name}`} loading="lazy" />
        {zone.points.map(({ x, y }, index) => <i key={index} style={{ left: `${x}%`, top: `${y}%` }} />)}
      </div>
    </>
  );
};

export { SpawnMap };
