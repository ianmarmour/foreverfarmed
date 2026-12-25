import { Drawer, type MantineTransition } from '@mantine/core';
import { type ReactNode, useCallback } from 'react';
import classes from './panel.module.css';

/** Props of {@link Panel}. */
interface PanelProps {
  readonly isOpen: boolean;
  /** Which visit of a view it shows. Each gets its own scrolling box. */
  readonly visit: string;
  /** How far down that visit starts, in pixels. */
  readonly scrollTop: number;
  readonly onScroll: (scrollTop: number) => void;
  /** Whether it has room for a map beside a list. */
  readonly isWide: boolean;
  /** The name of the view that the player came from, or null when there is no way back to one. */
  readonly backTo: string | null;
  readonly onBack: () => void;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** Props of {@link NoScrollArea}. */
interface NoScrollAreaProps {
  readonly children?: ReactNode;
}

const SLIDE: MantineTransition = { in: { transform: 'none' }, out: { transform: 'translateX(105%)' }, transitionProperty: 'transform' };
const SLIDE_TIME = 220;
const SHADE_TIME = 200;

/** Replaces the library's own scrolling box, because each visit brings its own. */
const NoScrollArea = ({ children }: NoScrollAreaProps) => children;

/** The panel that slides in from the right with everything about one thing. */
const Panel = ({ isOpen, visit, scrollTop, onScroll, isWide, backTo, onBack, onClose, children }: PanelProps) => {
  const start = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    box.scrollTop = scrollTop;
    box.focus({ preventScroll: true });
  }, [scrollTop]);
  return (
    <Drawer.Root
      opened={isOpen}
      onClose={onClose}
      withinPortal={false}
      scrollAreaComponent={NoScrollArea}
      transitionProps={{ transition: SLIDE, duration: SLIDE_TIME, timingFunction: 'ease' }}
    >
      <Drawer.Overlay className={classes.shade} transitionProps={{ duration: SHADE_TIME }} />
      <Drawer.Content classNames={{ content: `${classes.panel} ${isWide ? classes.wide : ''}` }}>
        <div key={visit} ref={start} className={classes.scroller} tabIndex={-1} data-autofocus onScroll={(event) => onScroll(event.currentTarget.scrollTop)}>
          <button className={classes.close} type="button" aria-label="Close" onClick={onClose}>✕</button>
          {backTo !== null && <button className={classes.back} type="button" aria-label={`Back to ${backTo}`} title={`Back to ${backTo}`} onClick={onBack}>←</button>}
          {children}
        </div>
      </Drawer.Content>
    </Drawer.Root>
  );
};

export { Panel };
