// The camera over a dungeon's map: it looks at a place from some yards away, turned and tilted.
import type { DungeonPoint } from '../../../schema/dungeon-map.ts';
import { findMean } from './timeline.ts';

/** Where the camera looks. */
interface Camera {
  readonly target: DungeonPoint;
  /** How far it is turned, in radians. North is up at 0. */
  readonly yaw: number;
  /** How far it is tilted, in radians: 0 from the side. */
  readonly pitch: number;
  /** Yards from the camera to the target. */
  readonly distance: number;
}

/** The size of the map on the screen, in pixels. */
interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** A place on the screen, in pixels. */
interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** Where a point of the dungeon is on the screen. */
interface ProjectedPoint extends ScreenPoint {
  /** Yards from the camera. */
  readonly depth: number;
}

/** Pixels that stay free at the edges of the screen. */
interface Insets {
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
}

/** What turns places in the dungeon into places on the screen. */
interface Lens {
  readonly camera: Camera;
  readonly viewport: Viewport;
  /** The same for the graphics card, column by column. */
  readonly matrix: Float32Array<ArrayBuffer>;
  readonly project: (point: DungeonPoint) => ProjectedPoint;
}

/** Straight down, but for a hair, so that north has a direction. */
const ABOVE = Math.PI / 2 - 0.0001;
const LOWEST_PITCH = 0.2;
/** Half the angle that the camera sees. */
const HALF_ANGLE = 0.46;
const NEAREST = 35;
const FARTHEST = 1600;
/** Where {@link fitCamera} starts, and how often it corrects itself. */
const FIT_DISTANCE = 400;
const FIT_ROUNDS = 14;
/** Below 1, so that it closes in without overshooting. */
const FIT_STEP = 0.8;

const multiply = (first: DungeonPoint, second: DungeonPoint): number => first.east * second.east + first.south * second.south + first.height * second.height;

/** The directions on the screen: to the right, up, and out of it. */
const findAxes = ({ yaw, pitch }: Camera) => {
  const [cosYaw, sinYaw, cosPitch, sinPitch] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  return {
    right: { east: cosYaw, south: sinYaw, height: 0 },
    up: { east: sinYaw * sinPitch, south: -cosYaw * sinPitch, height: cosPitch },
    back: { east: -sinYaw * cosPitch, south: cosYaw * cosPitch, height: sinPitch },
  };
};

/** Makes the lens of a camera. A flat one looks at the map as a picture, so heights don't count. */
const createLens = (camera: Camera, viewport: Viewport, isFlat: boolean): Lens => {
  const { target, distance } = camera;
  const { width, height } = viewport;
  const { right, up, back } = findAxes(camera);
  const eye = { east: target.east + back.east * distance, south: target.south + back.south * distance, height: target.height + back.height * distance };
  const focus = 1 / Math.tan(HALF_ANGLE);
  const [near, far] = [Math.max(1, distance * 0.05), distance * 6];
  const [sideways, inward, shift] = [(focus * height) / width, (far + near) / (near - far), (2 * far * near) / (near - far)];
  const matrix = new Float32Array([
    ...(['east', 'south', 'height'] as const).flatMap((axis) => [sideways * right[axis], focus * up[axis], inward * back[axis], -back[axis]]),
    -sideways * multiply(right, eye), -focus * multiply(up, eye), shift - inward * multiply(back, eye), multiply(back, eye),
  ]);
  const project = (point: DungeonPoint): ProjectedPoint => {
    const offset = { east: point.east - eye.east, south: point.south - eye.south, height: (isFlat ? 0 : point.height) - eye.height };
    const depth = -multiply(back, offset);
    const scale = (focus * height) / 2 / depth;
    return { x: width / 2 + multiply(right, offset) * scale, y: height / 2 - multiply(up, offset) * scale, depth };
  };
  return { camera, viewport, matrix, project };
};

const limitDistance = (distance: number): number => Math.max(NEAREST, Math.min(FARTHEST, distance));

/** Moves the map under the camera by some pixels. */
const panCamera = (camera: Camera, viewport: Viewport, x: number, y: number): Camera => {
  const yards = (camera.distance * 2 * Math.tan(HALF_ANGLE)) / viewport.height;
  const [cos, sin, down] = [Math.cos(camera.yaw), Math.sin(camera.yaw), y / Math.max(0.35, Math.sin(camera.pitch))];
  const { east, south, height } = camera.target;
  return { ...camera, target: { east: east - (x * cos - down * sin) * yards, south: south - (x * sin + down * cos) * yards, height } };
};

const zoomCamera = (camera: Camera, factor: number): Camera => ({ ...camera, distance: limitDistance(camera.distance * factor) });

const turnCamera = (camera: Camera, yaw: number, pitch: number): Camera => ({
  ...camera,
  yaw: camera.yaw + yaw,
  pitch: Math.max(LOWEST_PITCH, Math.min(ABOVE, camera.pitch + pitch)),
});

/** Moves the camera to where all of some points fill the screen. */
const fitCamera = (camera: Camera, viewport: Viewport, isFlat: boolean, points: readonly DungeonPoint[], height: number, insets: Insets): Camera => {
  const target = { east: findMean(points.map(({ east }) => east)), south: findMean(points.map(({ south }) => south)), height };
  const [innerWidth, innerHeight] = [viewport.width - 2 * insets.side, viewport.height - insets.top - insets.bottom];
  const start: Camera = { ...camera, target, distance: FIT_DISTANCE };
  return Array.from({ length: FIT_ROUNDS }).reduce<Camera>((current) => {
    const { project } = createLens(current, viewport, isFlat);
    const projected = points.map(project);
    const [left, right] = [Math.min(...projected.map(({ x }) => x)), Math.max(...projected.map(({ x }) => x))];
    const [top, bottom] = [Math.min(...projected.map(({ y }) => y)), Math.max(...projected.map(({ y }) => y))];
    const moved = panCamera(current, viewport, (viewport.width - left - right) / 2, insets.top + innerHeight / 2 - (top + bottom) / 2);
    const fill = Math.max((right - left) / innerWidth, (bottom - top) / innerHeight);
    return { ...moved, distance: Math.min(FARTHEST, current.distance * fill ** FIT_STEP) };
  }, start);
};

export { ABOVE, createLens, fitCamera, limitDistance, panCamera, turnCamera, zoomCamera };
export type { Camera, Insets, Lens, ProjectedPoint, ScreenPoint, Viewport };
