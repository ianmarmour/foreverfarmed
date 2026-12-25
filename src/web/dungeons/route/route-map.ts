// The map of a route on the page.
import { CLICK_DISTANCE, type ScreenPoint, listenToGestures } from '../../maps/gestures.ts';
import type { Store } from '../../providers/store.ts';
import type { Viewport } from './camera.ts';
import { type Engine, type MapFiles, type MapScreen, type MapStatus, createEngine, fitEngine, isFlat } from './engine.ts';
import { pan, pause, play, pointAt, requestPaint, restart, seek, showPart, showPull, showView, turn, zoom } from './moves.ts';
import type { Hit } from './paint/scene.ts';
import { describePull } from './paint/scene.ts';
import type { Route } from './route.ts';
import type { Timeline } from './timeline.ts';

/** A map that can be put on the page, and what the page can do with it. */
interface RouteMap {
  readonly route: Route;
  readonly timeline: Timeline;
  readonly status: Store<MapStatus>;
  /** Puts the map into an empty element, and returns what takes it away again. It fits the `ref` of the element. */
  readonly mount: (frame: HTMLElement | null) => (() => void) | undefined;
  readonly play: () => void;
  readonly pause: () => void;
  readonly restart: () => void;
  /** Moves the run to a time, in seconds since its start. */
  readonly seek: (time: number) => void;
  readonly zoom: (factor: number) => void;
  readonly showPart: (part: number) => void;
  readonly showView: (view: MapStatus['view']) => void;
  readonly showPull: (pull: number) => void;
  readonly pointAt: (pull: number | null) => void;
}

/** Canvases get at most this many pixels for each pixel of the page. */
const MOST_DENSITY = 2;
const KEY_STEP = 50;
/** What the arrow keys do on the map from above, in pixels, and in 3D, in radians. */
const ARROWS: ReadonlyMap<string, { readonly move: readonly [number, number]; readonly turn: readonly [number, number] }> = new Map([
  ['ArrowLeft', { move: [KEY_STEP, 0], turn: [0.1, 0] }],
  ['ArrowRight', { move: [-KEY_STEP, 0], turn: [-0.1, 0] }],
  ['ArrowUp', { move: [0, KEY_STEP], turn: [0, 0.08] }],
  ['ArrowDown', { move: [0, -KEY_STEP], turn: [0, -0.08] }],
]);
const ZOOM_KEYS: ReadonlyMap<string, number> = new Map([['+', 0.88], ['=', 0.88], ['-', 1.14]]);
/** How far a pixel turns the map in 3D, in radians. */
const TURN_STEP = { yaw: -0.006, pitch: 0.005 } as const;
const WHEEL_STEP = 0.0012;

const createCanvas = (frame: HTMLElement): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  frame.append(canvas);
  return canvas;
};

const openPen = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const context = canvas.getContext('2d');
  if (!context) throw new Error("The browser can't draw the map.");
  return context;
};

const createScreen = (frame: HTMLElement): MapScreen => {
  const floorCanvas = createCanvas(frame);
  const canvas = createCanvas(frame);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Map of the run: drag to move, scroll to zoom');
  return { floorCanvas, overlay: openPen(canvas), pen: openPen(document.createElement('canvas')) };
};

/** What the pointer is on: a mark, or anywhere in the area of a pull. */
const findHit = ({ painted: { hits, areas }, screen, viewport, route }: Engine, { x, y }: ScreenPoint): Hit | null => {
  const mark = hits.findLast((hit) => Math.hypot(hit.x - x, hit.y - y) <= hit.radius);
  if (mark || !screen) return mark ?? null;
  const density = screen.overlay.canvas.width / viewport.width;
  const area = areas.findLast(({ path }) => screen.overlay.isPointInPath(path, x * density, y * density));
  const pull = area && route.pulls[area.pull];
  return pull ? { x, y, radius: 0, title: describePull(area.pull, pull.bossName), text: pull.text, pull: area.pull, part: null } : null;
};

/** Drags the map from above, or turns it in 3D. A drag away from the group stops following it. */
const drag = (engine: Engine, { x, y }: ScreenPoint, total: number, isOtherKind: boolean): void => {
  engine.store.change({ tip: null });
  if (!isFlat(engine) && !isOtherKind) return turn(engine, x * TURN_STEP.yaw, y * TURN_STEP.pitch);
  if (total >= CLICK_DISTANCE) engine.follow = null;
  if (!engine.follow) pan(engine, x, y);
};

const pressKey = (engine: Engine, key: string): boolean => {
  const factor = ZOOM_KEYS.get(key);
  const arrow = ARROWS.get(key);
  if (factor !== undefined) zoom(engine, factor);
  if (arrow && isFlat(engine)) {
    engine.follow = null;
    pan(engine, ...arrow.move);
  } else if (arrow) turn(engine, ...arrow.turn);
  return factor !== undefined || arrow !== undefined;
};

const listenToPlayer = (engine: Engine, canvas: HTMLCanvasElement, signal: AbortSignal): void => {
  const { store } = engine;
  listenToGestures(canvas, {
    onHover: (spot, isMouse) => {
      const hit = findHit(engine, spot);
      canvas.style.cursor = hit ? 'pointer' : '';
      store.change({ tip: hit && { ...spot, title: hit.title, text: hit.text, pull: hit.pull } });
      if (isMouse) pointAt(engine, hit?.pull ?? null);
    },
    onLeave: () => {
      store.change({ tip: null });
      pointAt(engine, null);
    },
    onTap: (spot) => {
      const hit = findHit(engine, spot);
      if (hit?.part != null) showPart(engine, hit.part);
      else if (hit?.pull != null) store.change({ listed: { pull: hit.pull, isSmooth: true } });
    },
    onDrag: (move, total, isOtherKind) => drag(engine, move, total, isOtherKind),
    onPinch: (factor, move) => {
      zoom(engine, factor);
      if (!engine.follow) pan(engine, move.x, move.y);
    },
    onWheel: (distance) => zoom(engine, Math.exp(distance * WHEEL_STEP)),
    onKey: (key) => pressKey(engine, key),
    onGrab: (isGrabbed) => {
      const rest = store.read().tip ? 'pointer' : '';
      canvas.style.cursor = isGrabbed ? 'grabbing' : rest;
    },
  }, signal);
};

/** Gives the canvases the size of their element. The first time, the whole map is brought into view. */
const resize = (engine: Engine, { width, height }: Viewport): void => {
  if (width < 2 || !engine.screen) return;
  const isFirst = engine.viewport.width === 0;
  const density = Math.min(MOST_DENSITY, window.devicePixelRatio || 1);
  const { overlay, pen, floorCanvas } = engine.screen;
  for (const canvas of [overlay.canvas, pen.canvas, floorCanvas]) {
    canvas.width = width * density;
    canvas.height = height * density;
  }
  engine.viewport = { width, height };
  if (isFirst) fitEngine(engine);
  requestPaint(engine);
};

const mount = (engine: Engine, frame: HTMLElement): (() => void) => {
  const listening = new AbortController();
  const screen = createScreen(frame);
  engine.screen = screen;
  listenToPlayer(engine, screen.overlay.canvas, listening.signal);
  // It sees the exact size on the page itself, which stays the same while the panel around the map slides in.
  const observer = new ResizeObserver((entries) => { for (const { contentRect } of entries) resize(engine, contentRect); });
  observer.observe(frame);
  return () => {
    observer.disconnect();
    listening.abort();
    if (engine.nextFrame !== null) cancelAnimationFrame(engine.nextFrame);
    engine.nextFrame = null;
    engine.screen = null;
    engine.drawFloors = null;
    frame.replaceChildren();
  };
};

const createRouteMap = (route: Route, files: MapFiles): RouteMap => {
  const engine = createEngine(route, files);
  return {
    route,
    timeline: engine.timeline,
    status: engine.store,
    mount: (frame) => (frame ? mount(engine, frame) : undefined),
    play: () => play(engine),
    pause: () => pause(engine),
    restart: () => restart(engine),
    seek: (time) => seek(engine, time),
    zoom: (factor) => zoom(engine, factor),
    showPart: (part) => showPart(engine, part),
    showView: (view) => showView(engine, view),
    showPull: (pull) => showPull(engine, pull),
    pointAt: (pull) => pointAt(engine, pull),
  };
};

export { createRouteMap };
export type { RouteMap };
