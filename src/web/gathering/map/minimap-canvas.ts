// Draws the minimap pictures on a canvas that lies on the zone map. A picture of its own for each tile would show seams.
import type { Store } from '../../providers/store.ts';
import { FIRST_ZOOM, type MapArea, type MinimapTile, findArea, findOpacity, hasView, listTiles } from './minimap.ts';
import type { LoopRoute } from './route.ts';
import type { LoopStatus } from './status.ts';
import type { MapView } from './view.ts';

/** What the canvas shows now. */
interface Drawn {
  readonly area: MapArea;
  readonly zoom: number;
}

/** The canvas while it is on the page. */
interface Minimap {
  readonly zone: LoopRoute['zone'];
  readonly canvas: HTMLCanvasElement;
  readonly status: Store<LoopStatus>;
  readonly pictures: Map<string, HTMLImageElement>;
  /** Aborted when the canvas leaves the page. */
  readonly signal: AbortSignal;
  /** What it shows, or null when it has to be drawn again. */
  drawn: Drawn | null;
  nextFrame: number | null;
}

/** The canvas is drawn again once the zoom has changed by this factor. */
const STRETCH = 1.4;
/** The most pixels that a canvas can be wide on every phone. */
const LARGEST = 4096;

const findPicture = (minimap: Minimap, { name }: MinimapTile): HTMLImageElement => {
  const known = minimap.pictures.get(name);
  if (known) return known;
  const picture = new Image();
  picture.addEventListener('load', () => {
    minimap.drawn = null;
    update(minimap);
  }, { signal: minimap.signal });
  picture.src = `/data/minimap/${minimap.zone.mapId}/${name}.webp`;
  minimap.pictures.set(name, picture);
  return picture;
};

/** Puts the canvas on an area, as sharp as the screen. */
const placeCanvas = ({ canvas }: Minimap, { x, y, span }: MapArea, { zoom }: MapView): void => {
  const { clientWidth = 0, clientHeight = 0 } = canvas.parentElement ?? {};
  /** How many times larger than the frame the area is. */
  const frames = (span / 100) * zoom;
  const scale = Math.min(frames * (window.devicePixelRatio || 1), LARGEST / Math.max(clientWidth, clientHeight, 1));
  canvas.width = Math.round(clientWidth * scale);
  canvas.height = Math.round(clientHeight * scale);
  Object.assign(canvas.style, { left: `${x}%`, top: `${y}%`, width: `${span}%`, height: `${span}%` });
};

const draw = (minimap: Minimap): void => {
  const { canvas, status, zone } = minimap;
  const context = canvas.getContext('2d');
  if (!context) return;
  const { view } = status.read();
  const area = findArea(view);
  placeCanvas(minimap, area, view);
  minimap.drawn = { area, zoom: view.zoom };
  context.imageSmoothingQuality = 'high';
  for (const tile of listTiles(area, zone.box)) {
    const picture = findPicture(minimap, tile);
    // Pictures of open sea don't exist.
    if (!picture.complete || picture.naturalWidth === 0) continue;
    const [across, down] = [canvas.width / area.span, canvas.height / area.span];
    // Rounded outward to whole pixels, so that neighbors never leave a gap.
    const [left, top] = [Math.floor((tile.x - area.x) * across), Math.floor((tile.y - area.y) * down)];
    const [right, bottom] = [Math.ceil((tile.x + tile.width - area.x) * across), Math.ceil((tile.y + tile.height - area.y) * down)];
    context.drawImage(picture, left, top, right - left, bottom - top);
  }
};

/** Draws the canvas again if it no longer fits the view, at most once a frame. */
const update = (minimap: Minimap): void => {
  const { canvas, status, drawn } = minimap;
  const { view } = status.read();
  canvas.style.opacity = String(findOpacity(view.zoom));
  const stretch = drawn ? Math.max(view.zoom / drawn.zoom, drawn.zoom / view.zoom) : Infinity;
  if (view.zoom < FIRST_ZOOM || (drawn && stretch < STRETCH && hasView(drawn.area, view))) return;
  minimap.nextFrame ??= requestAnimationFrame(() => {
    minimap.nextFrame = null;
    draw(minimap);
  });
};

/** Returns what draws the minimap on a canvas, and takes it away again. It fits the `ref` of the canvas. */
const createMinimap = (zone: LoopRoute['zone'], status: Store<LoopStatus>) => (canvas: HTMLCanvasElement | null): (() => void) | undefined => {
  if (!canvas) return undefined;
  const listening = new AbortController();
  const minimap: Minimap = { zone, canvas, status, pictures: new Map(), signal: listening.signal, drawn: null, nextFrame: null };
  const unsubscribe = status.subscribe(() => update(minimap));
  update(minimap);
  return () => {
    unsubscribe();
    listening.abort();
    if (minimap.nextFrame !== null) cancelAnimationFrame(minimap.nextFrame);
  };
};

export { createMinimap };
