// What the player can do with the map of a route.
import type { DungeonPoint } from '../../../schema/dungeon-map.ts';
import { ABOVE, limitDistance, panCamera, turnCamera, zoomCamera } from './camera.ts';
import { type Engine, type MapStatus, fitEngine, isFlat, paintEngine } from './engine.ts';
import { createFloorMesh } from './floors/floor-mesh.ts';
import { createFloorView } from './floors/floor-view.ts';
import { countDone, findGroup, findMean, findPart, isFighting, listPullPoints } from './timeline.ts';

/** How many times faster than a real run it plays. */
const WALK_PLAYBACK = 10;
const FIGHT_PLAYBACK = 30;
/** While it plays, the camera is over the group from this many yards. */
const FOLLOW_DISTANCE = 170;
/** Seconds in which the camera glides about two thirds of the way there. */
const GLIDE = 0.22;
/** More than enough seconds to have glided there. */
const ARRIVED = 9;
/** Yards from the camera to a pull that is chosen in the list. */
const PULL_DISTANCE = 150;
const TILT = { yaw: 0.35, pitch: 0.95 } as const;

/** Asks for one more frame. While the run plays, each frame asks for the next. */
const requestPaint = (engine: Engine): void => {
  if (engine.nextFrame !== null || !engine.screen) return;
  engine.nextFrame = requestAnimationFrame((now) => {
    const seconds = (now - engine.lastFrame) / 1000;
    engine.nextFrame = null;
    engine.lastFrame = now;
    if (engine.store.read().isPlaying) advance(engine, seconds);
    paintEngine(engine, () => requestPaint(engine));
    if (engine.store.read().isPlaying) requestPaint(engine);
  });
};

const findGroupPoint = (engine: Engine): DungeonPoint | null => {
  const group = findGroup(engine.timeline, engine.store.read().time);
  return group && { ...group.point, height: isFlat(engine) ? 0 : group.point.height };
};

/** Moves the camera to the group, `seconds` after it last was. */
const accompany = (engine: Engine, seconds: number): void => {
  const { follow, camera } = engine;
  const point = findGroupPoint(engine);
  if (!follow || !point) return;
  const left = Math.exp(-seconds / GLIDE);
  const offset = { east: follow.offset.east * left, south: follow.offset.south * left, height: follow.offset.height * left };
  const target = { east: point.east + offset.east, south: point.south + offset.south, height: point.height + offset.height };
  const distance = follow.isNearing ? camera.distance + (FOLLOW_DISTANCE - camera.distance) * (1 - left) : camera.distance;
  engine.follow = { ...follow, offset };
  engine.camera = { ...camera, target, distance };
};

/** Shows another part of the map, and all of it unless the camera is told to stay. */
const showPart = (engine: Engine, part: number, staysPut = false): void => {
  if (part === engine.store.read().part || engine.route.partStarts[part] === undefined) return;
  engine.store.change({ part });
  if (!staysPut && isFlat(engine)) fitEngine(engine);
  requestPaint(engine);
};

/** Moves the run to a time. The map and the list go along with the group. */
const seek = (engine: Engine, time: number): void => {
  const { store, timeline } = engine;
  const { isPlaying, time: before } = store.read();
  const next = countDone(timeline, time);
  const isNews = time > 0 && next !== countDone(timeline, before);
  store.change({ time, ...(isNews ? { listed: { pull: next, isSmooth: isPlaying } } : {}) });
  const group = findGroup(timeline, time);
  if (time > 0 && group) showPart(engine, group.part, engine.follow !== null);
  accompany(engine, 0);
  requestPaint(engine);
};

const play = (engine: Engine): void => {
  const { store, timeline, camera } = engine;
  if (store.read().time >= timeline.end) seek(engine, 0);
  const point = findGroupPoint(engine);
  if (!point) return;
  const { target } = camera;
  const offset = { east: target.east - point.east, south: target.south - point.south, height: target.height - point.height };
  engine.follow = { isNearing: camera.distance > FOLLOW_DISTANCE, offset };
  engine.lastFrame = performance.now();
  store.change({ isPlaying: true });
  requestPaint(engine);
};

const pause = ({ store }: Engine): void => store.change({ isPlaying: false });

/** Lets the run go on for some seconds. */
const advance = (engine: Engine, seconds: number): void => {
  const { store, timeline, route } = engine;
  const { time } = store.read();
  const speed = route.pace * (isFighting(timeline, time) ? FIGHT_PLAYBACK : WALK_PLAYBACK);
  accompany(engine, seconds);
  seek(engine, Math.min(timeline.end, time + seconds * speed));
  if (store.read().time >= timeline.end) pause(engine);
};

/** Goes back to the start, with the whole map in view. */
const restart = (engine: Engine): void => {
  pause(engine);
  engine.follow = null;
  engine.store.change({ time: 0, part: 0 });
  fitEngine(engine);
  requestPaint(engine);
};

const zoom = (engine: Engine, factor: number): void => {
  if (engine.follow) engine.follow = { ...engine.follow, isNearing: false };
  engine.camera = zoomCamera(engine.camera, factor);
  requestPaint(engine);
};

const pan = (engine: Engine, x: number, y: number): void => {
  engine.camera = panCamera(engine.camera, engine.viewport, x, y);
  requestPaint(engine);
};

const turn = (engine: Engine, yaw: number, pitch: number): void => {
  engine.camera = turnCamera(engine.camera, yaw, pitch);
  requestPaint(engine);
};

/** Stands out a pull on the map and in the list. */
const pointAt = (engine: Engine, pull: number | null): void => {
  if (pull === engine.store.read().pointedPull) return;
  engine.store.change({ pointedPull: pull });
  requestPaint(engine);
};

/** Moves the camera over a pull. */
const showPull = (engine: Engine, index: number): void => {
  const { route } = engine;
  const pull = route.pulls[index];
  if (!pull) return;
  engine.follow = null;
  showPart(engine, findPart(route.partStarts, pull.at), true);
  const points = listPullPoints(route, pull);
  const height = isFlat(engine) ? 0 : (points[0]?.height ?? 0);
  const target = { east: findMean(points.map(({ east }) => east)), south: findMean(points.map(({ south }) => south)), height };
  engine.camera = { ...engine.camera, target, distance: limitDistance(Math.min(engine.camera.distance, PULL_DISTANCE)) };
  engine.store.change({ pointedPull: index });
  requestPaint(engine);
};

const changeView = (engine: Engine, view: MapStatus['view']): void => {
  engine.store.change({ view });
  engine.camera = { ...engine.camera, ...(view === '3d' ? TILT : { yaw: 0, pitch: ABOVE }) };
  if (engine.follow && engine.store.read().isPlaying) accompany(engine, ARRIVED);
  else fitEngine(engine);
  requestPaint(engine);
};

const loadFloorView = async (engine: Engine): Promise<void> => {
  const { files, route, screen } = engine;
  if (!screen) return;
  const picture = new Image();
  picture.src = files.picture;
  const [floors] = await Promise.all([files.loadFloors(), picture.decode()]);
  const mesh = createFloorMesh(floors, route.size, Math.min(...route.way.map(({ height }) => height)));
  engine.drawFloors = createFloorView(screen.floorCanvas, mesh, picture, route.size);
};

/** Shows the map from above, or tilted over the dungeon's floors, which load the first time. */
const showView = (engine: Engine, view: MapStatus['view']): void => {
  const { store } = engine;
  if (view === 'map' || engine.drawFloors) return changeView(engine, view);
  if (store.read().floors === 'loading') return;
  store.change({ floors: 'loading' });
  loadFloorView(engine).then(
    () => {
      store.change({ floors: 'ready' });
      changeView(engine, view);
    },
    () => store.change({ floors: 'missing' }),
  );
};

export { pan, pause, play, pointAt, requestPaint, restart, seek, showPart, showPull, showView, turn, zoom };
