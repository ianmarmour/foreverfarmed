import type { Rider } from './rider.ts';
import type { MapView } from './view.ts';

/** What the page shows about the map of a loop. */
interface LoopStatus {
  /** Seconds since the start of the lap. */
  readonly time: number;
  readonly isPlaying: boolean;
  readonly isGrabbed: boolean;
  readonly view: MapView;
  readonly rider: Rider;
  /** The site that the rider gets to next. */
  readonly nextSite: number | null;
}

export type { LoopStatus };
