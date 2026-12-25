import { type ReactNode, useDeferredValue } from 'react';
import { usePanelVisit } from '../visit.ts';

/** Props of {@link WhenReady}. */
interface WhenReadyProps {
  /** What stands there until then. */
  readonly fallback?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Shows a part of a panel as soon as its files are here, and at once when the player comes back to the panel. React would keep
 * the fallback of a `Suspense` for at least 300 ms.
 */
const WhenReady = ({ fallback = null, children }: WhenReadyProps) => (useDeferredValue(true, usePanelVisit().isRevisit) ? children : fallback);

export { WhenReady };
