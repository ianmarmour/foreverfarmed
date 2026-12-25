import { type ReactNode, useDeferredValue } from 'react';

/** Props of {@link WhenReady}. */
interface WhenReadyProps {
  /** What stands there until then. */
  readonly fallback?: ReactNode;
  /** Whether the files are here for sure, so that the children can show at once. */
  readonly isReady?: boolean;
  readonly children: ReactNode;
}

/**
 * Shows its children as soon as their files are here. It is for a part of a view that is already on the screen: there,
 * React would keep the fallback of a `Suspense` for at least 300 ms.
 */
const WhenReady = ({ fallback = null, isReady = false, children }: WhenReadyProps) => (useDeferredValue(true, isReady) ? children : fallback);

export { WhenReady };
