// What a player does with the pointer, the wheel, and the keys on a map.

/** A place on a map, in pixels from its top left corner. */
interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** A finger or a pressed mouse button. */
interface Press extends ScreenPoint {
  readonly button: number;
}

/** What a map does about each gesture. Amounts are in pixels. What a map leaves out does nothing. */
interface GestureHandlers {
  readonly onHover?: (spot: ScreenPoint, isMouse: boolean) => void;
  readonly onLeave?: () => void;
  readonly onTap?: (spot: ScreenPoint) => void;
  readonly onDoubleTap?: (spot: ScreenPoint) => void;
  /** The map was dragged. `total` is how far since it was grabbed. The other button, or Shift, asks for the other kind of drag. */
  readonly onDrag: (move: ScreenPoint, total: number, isOtherKind: boolean) => void;
  /** Two fingers moved. `factor` is under 1 when they moved apart. */
  readonly onPinch: (factor: number, move: ScreenPoint) => void;
  readonly onWheel: (distance: number, spot: ScreenPoint) => void;
  /** Says whether the key does something. */
  readonly onKey?: (key: string) => boolean;
  /** The map was grabbed, or let go. */
  readonly onGrab: (isGrabbed: boolean) => void;
}

/** A press that moves less than this is a click. */
const CLICK_DISTANCE = 6;
const OTHER_BUTTON = 2;
/** Pixels for each unit that a wheel can count in: pixels, lines, and pages. */
const WHEEL_UNITS = [1, 33, 400] as const;

const findSpot = (element: HTMLElement, { clientX, clientY }: MouseEvent): ScreenPoint => {
  const { left, top } = element.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
};

/** Follows the fingers on a map. */
const listenToPresses = (element: HTMLElement, { onHover, onLeave, onTap, onDrag, onPinch, onGrab }: GestureHandlers, signal: AbortSignal): void => {
  const presses = new Map<number, Press>();
  let total = 0;
  let spread = 0;
  const move = (event: PointerEvent, press: Press): void => {
    const step = { x: event.clientX - press.x, y: event.clientY - press.y };
    const other = [...presses].find(([id]) => id !== event.pointerId)?.[1];
    total += Math.abs(step.x) + Math.abs(step.y);
    presses.set(event.pointerId, { ...press, x: event.clientX, y: event.clientY });
    if (!other) return onDrag(step, total, press.button === OTHER_BUTTON || event.shiftKey);
    const distance = Math.hypot(event.clientX - other.x, event.clientY - other.y);
    onPinch(spread > 0 ? spread / distance : 1, { x: step.x / 2, y: step.y / 2 });
    spread = distance;
  };
  const release = (event: PointerEvent): void => {
    presses.delete(event.pointerId);
    spread = 0;
    if (presses.size === 0) onGrab(false);
    if (event.type === 'pointerup' && total < CLICK_DISTANCE) onTap?.(findSpot(element, event));
  };
  element.addEventListener('pointerdown', (event) => {
    element.setPointerCapture(event.pointerId);
    presses.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button });
    total = 0;
    spread = 0;
    onGrab(true);
  }, { signal });
  element.addEventListener('pointermove', (event) => {
    const press = presses.get(event.pointerId);
    if (press) move(event, press);
    else onHover?.(findSpot(element, event), event.pointerType === 'mouse');
  }, { signal });
  element.addEventListener('pointerup', release, { signal });
  element.addEventListener('pointercancel', release, { signal });
  element.addEventListener('pointerleave', () => { if (presses.size === 0) onLeave?.(); }, { signal });
};

/** Tells a map about each gesture, until `signal` is aborted. */
const listenToGestures = (element: HTMLElement, handlers: GestureHandlers, signal: AbortSignal): void => {
  listenToPresses(element, handlers, signal);
  element.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  element.addEventListener('wheel', (event) => {
    event.preventDefault();
    handlers.onWheel(event.deltaY * (WHEEL_UNITS[event.deltaMode] ?? 1), findSpot(element, event));
  }, { signal, passive: false });
  element.addEventListener('dblclick', (event) => handlers.onDoubleTap?.(findSpot(element, event)), { signal });
  element.addEventListener('keydown', (event) => { if (handlers.onKey?.(event.key)) event.preventDefault(); }, { signal });
};

export { CLICK_DISTANCE, listenToGestures };
export type { GestureHandlers, ScreenPoint };
