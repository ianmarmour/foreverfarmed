import { useDisclosure } from '@mantine/hooks';
import type { ReactNode } from 'react';
import { Popup } from '../popup/popup.tsx';
import classes from './settings-menu.module.css';

/** Props of {@link SettingsMenu}. */
interface SettingsMenuProps {
  /** The settings, one component each. */
  readonly children: ReactNode;
  readonly isWide?: boolean;
}

const GEAR =
  'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z';

const GearIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d={GEAR} />
  </svg>
);

/** The button above a board that opens the tab's settings. */
const SettingsMenu = ({ children, isWide = false }: SettingsMenuProps) => {
  const [isOpen, { toggle, close }] = useDisclosure();
  const button = <button className={classes.button} type="button" aria-expanded={isOpen} onClick={toggle}><GearIcon />Settings</button>;
  return (
    <div className={classes.settings}>
      <Popup target={button} position="bottom-end" isOpen={isOpen} onClose={close} className={`${classes.menu} ${isWide ? classes.wide : ''}`}>
        {children}
      </Popup>
    </div>
  );
};

export { SettingsMenu };
