import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { DungeonFarm } from '../../../../domain/dungeon.ts';
import { listEntries } from '../../../dungeons/route/entries.ts';
import { createRouteMap } from '../../../dungeons/route/route-map.ts';
import { createRoute } from '../../../dungeons/route/route.ts';
import { createDungeonFloorsQuery } from '../../../files/data.ts';
import { useDungeonMap, useMobs } from '../../../providers/catalog.ts';
import { useDungeons } from '../../../providers/dungeons.tsx';
import { useNames } from '../../../providers/shared-data.tsx';
import { RouteList } from './route-list.tsx';
import classes from './route.module.css';
import { RunPlayer } from './run-player.tsx';

/** Props of {@link RouteSection}. */
interface RouteSectionProps {
  readonly farm: DungeonFarm;
  /** The name of its map. */
  readonly map: string;
}

const useRoute = (farm: DungeonFarm, name: string) => {
  const client = useQueryClient();
  const { context } = useDungeons();
  const data = useDungeonMap(name);
  const mobs = useMobs();
  const { findMobName } = useNames();
  return useMemo(() => {
    const findName = (mobId: number): string => {
      const mob = mobs.get(mobId);
      return mob ? findMobName(mob) : '';
    };
    const route = createRoute(data, farm, context, findName);
    const { partStarts } = route;
    const map = createRouteMap(route, {
      picture: `/data/dungeon-maps/${name}.webp`,
      partPictures: partStarts.map((_, part) => `/data/dungeon-maps/${name}${partStarts.length > 1 ? `.${part + 1}` : ''}.webp`),
      loadFloors: () => client.query(createDungeonFloorsQuery(name)),
    });
    return { map, entries: listEntries(route, farm, context, findName) };
  }, [client, data, farm, context, mobs, findMobName, name]);
};

/** Holds the place of the map while it loads. */
const RoutePlaceholder = () => <div className={classes.route}><div className={classes.player}><div className={classes.map} /></div></div>;

/** A dungeon's map with the way through it, and what is on that way in order. */
const RouteSection = ({ farm, map: name }: RouteSectionProps) => {
  const { map, entries } = useRoute(farm, name);
  return (
    <div className={classes.route}>
      <RunPlayer map={map} groupSize={farm.groupSize} />
      <RouteList map={map} entries={entries} groupSize={farm.groupSize} />
    </div>
  );
};

export { RoutePlaceholder, RouteSection };
