// The map of a loop: what is on show, where the rider is, and what the player can do with it.
import { CLICK_DISTANCE, type ScreenPoint, listenToGestures } from '../../maps/gestures.ts';
import { type Store, createStore } from '../../providers/store.ts';
import { createMinimap } from './minimap-canvas.ts';
import { findNextSite, findRider, findRiderPoint } from './rider.ts';
import { LINE_UNITS, type LoopRoute } from './route.ts';
import type { LoopStatus } from './status.ts';
import { CLOSEST, type MapSpot, type MapView, PERCENT, centerView, findCenter, fitView, limitView, zoomView } from './view.ts';

/** The view goes along with the rider. */
interface Follow {
  /** The zoom that it still glides to, or null once the player has chosen another. */
  readonly zoom: number | null;
  /** How far it still is from the rider, in percent of the map. */
  readonly offset: MapSpot;
}

/** Everything that changes while a map is open. */
interface LoopEngine {
  readonly route: LoopRoute;
  /** The view of the whole loop. */
  readonly fit: MapView;
  readonly store: Store<LoopStatus>;
  frame: HTMLElement | null;
  follow: Follow | null;
  nextFrame: number | null;
  /** When the last frame was, in milliseconds, or null before the first. */
  lastFrame: number | null;
}

/** The map of a loop, and what the page can do with it. */
interface LoopMap {
  readonly route: LoopRoute;
  readonly status: Store<LoopStatus>;
  /** Follows the pointer on an element, until the function that it returns is called. It fits the `ref` of the element. */
  readonly mount: (frame: HTMLElement | null) => (() => void) | undefined;
  /** Draws the minimap on a canvas in the same way. */
  readonly mountMinimap: (canvas: HTMLCanvasElement | null) => (() => void) | undefined;
  readonly play: () => void;
  readonly pause: () => void;
  readonly restart: () => void;
  /** Moves the rider to a time, in seconds since the start of the lap. */
  readonly seek: (time: number) => void;
  readonly zoom: (factor: number) => void;
}

/** How many times faster than a real lap it plays. */
const PLAYBACK = 10;
/** While it plays, the view is this many yards wide, and at least this many times closer than the view of the loop. */
const FOLLOW_YARDS = 900;
const FOLLOW_ZOOM = 1.5;
/** Seconds in which the view glides about two thirds of the way to the rider. */
const GLIDE = 0.22;
const WHEEL_STEP = -0.0037;
const DOUBLE_TAP_ZOOM = 2;

/** Shows a time and a view. */
const show = ({ route, store, frame }: LoopEngine, change: Partial<Pick<LoopStatus, 'time' | 'view'>>): void => {
  const { time, view } = { ...store.read(), ...change };
  const { clientWidth = 0, clientHeight = 0 } = frame ?? {};
  const scale = { x: (clientWidth * view.zoom) / LINE_UNITS, y: (clientHeight * view.zoom) / LINE_UNITS };
  store.change({ time, view, rider: findRider(route.points, time, scale), nextSite: findNextSite(route.stops, time) });
};

const showView = (engine: LoopEngine, view: MapView): void => show(engine, { view: limitView(view, engine.fit, engine.follow !== null) });

const findRiderSpot = ({ route }: LoopEngine, time: number): MapSpot => {
  const { x, y } = findRiderPoint(route.points, time);
  return { x: x / PERCENT, y: y / PERCENT };
};

/** Moves the rider to a time, and the view along with it, `seconds` after they last moved. */
const move = (engine: LoopEngine, time: number, seconds: number): void => {
  const { follow, fit, store } = engine;
  if (!follow) return show(engine, { time });
  const { zoom } = store.read().view;
  const left = Math.exp(-seconds / GLIDE);
  const offset = { x: follow.offset.x * left, y: follow.offset.y * left };
  const spot = findRiderSpot(engine, time);
  const closer = follow.zoom === null ? zoom : zoom * (follow.zoom / zoom) ** (1 - left);
  engine.follow = { ...follow, offset };
  show(engine, { time, view: limitView(centerView(closer, { x: spot.x + offset.x, y: spot.y + offset.y }), fit, true) });
};

const pause = (engine: LoopEngine): void => {
  if (engine.nextFrame !== null) cancelAnimationFrame(engine.nextFrame);
  engine.nextFrame = null;
  engine.store.change({ isPlaying: false });
};

/** Lets the lap go on, frame by frame, until it is over. */
const advance = (engine: LoopEngine): void => {
  engine.nextFrame = requestAnimationFrame((now) => {
    const seconds = engine.lastFrame === null ? 0 : (now - engine.lastFrame) / 1000;
    const time = Math.min(engine.route.end, engine.store.read().time + seconds * PLAYBACK);
    engine.lastFrame = now;
    move(engine, time, seconds);
    if (time >= engine.route.end) pause(engine);
    else advance(engine);
  });
};

/** Plays the lap from where it is, or from the start when it is over. The view goes to the rider and stays with it. */
const play = (engine: LoopEngine): void => {
  const { route: { end, zone: { box: [, minWest, , maxWest] } }, store, fit } = engine;
  if (end === 0 || store.read().isPlaying) return;
  if (store.read().time >= end) show(engine, { time: 0 });
  const { time, view } = store.read();
  const [center, spot] = [findCenter(view), findRiderSpot(engine, time)];
  const zoom = Math.min(CLOSEST, Math.max((maxWest - minWest) / FOLLOW_YARDS, fit.zoom * FOLLOW_ZOOM));
  engine.follow = { zoom: view.zoom < zoom ? zoom : null, offset: { x: center.x - spot.x, y: center.y - spot.y } };
  engine.lastFrame = null;
  store.change({ isPlaying: true });
  advance(engine);
};

/** Goes back to the start, with the whole loop in view. */
const restart = (engine: LoopEngine): void => {
  pause(engine);
  engine.follow = null;
  show(engine, { time: 0, view: limitView(engine.fit, engine.fit, false) });
};

/** Turns pixels into shares of the frame. */
const measure = (frame: HTMLElement, { x, y }: ScreenPoint): MapSpot => {
  const { width, height } = frame.getBoundingClientRect();
  return { x: x / width, y: y / height };
};

/** Zooms in around a place in the frame. With a rider to follow, it is around the rider. */
const zoom = (engine: LoopEngine, factor: number, spot?: ScreenPoint): void => {
  const { frame, follow, store } = engine;
  if (follow) engine.follow = { ...follow, zoom: null };
  showView(engine, zoomView(store.read().view, factor, spot && frame && !follow ? measure(frame, spot) : undefined));
};

const pan = (engine: LoopEngine, step: ScreenPoint): void => {
  const { frame, store } = engine;
  if (!frame) return;
  const { zoom: scale, x, y } = store.read().view;
  const share = measure(frame, step);
  showView(engine, { zoom: scale, x: x - (share.x * 100) / scale, y: y - (share.y * 100) / scale });
};

const mount = (engine: LoopEngine, frame: HTMLElement): (() => void) => {
  const listening = new AbortController();
  engine.frame = frame;
  listenToGestures(frame, {
    onDoubleTap: (spot) => zoom(engine, DOUBLE_TAP_ZOOM, spot),
    onDrag: (step, total) => {
      // Dragged away from the rider, the view stays where it is put.
      if (total >= CLICK_DISTANCE) engine.follow = null;
      if (!engine.follow) pan(engine, step);
    },
    onPinch: (factor, step) => {
      zoom(engine, 1 / factor);
      if (!engine.follow) pan(engine, step);
    },
    onWheel: (distance, spot) => zoom(engine, Math.min(2, Math.max(0.5, Math.exp(distance * WHEEL_STEP))), spot),
    onGrab: (isGrabbed) => engine.store.change({ isGrabbed }),
  }, listening.signal);
  // Now that the size of the map is known, so is where the rider faces.
  show(engine, {});
  return () => {
    listening.abort();
    pause(engine);
    engine.frame = null;
  };
};

const createLoopMap = (route: LoopRoute): LoopMap => {
  const fit = fitView(route.points);
  const start: LoopStatus = { time: 0, isPlaying: false, isGrabbed: false, view: limitView(fit, fit, false), rider: { x: 0, y: 0, angle: 0 }, nextSite: null };
  const engine: LoopEngine = { route, fit, store: createStore(start), frame: null, follow: null, nextFrame: null, lastFrame: null };
  return {
    route,
    status: engine.store,
    mount: (frame) => (frame ? mount(engine, frame) : undefined),
    mountMinimap: createMinimap(route.zone, engine.store),
    play: () => play(engine),
    pause: () => pause(engine),
    restart: () => restart(engine),
    seek: (time) => move(engine, time, 0),
    zoom: (factor) => zoom(engine, factor),
  };
};

export { createLoopMap };
export type { LoopMap };
