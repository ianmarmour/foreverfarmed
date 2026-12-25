import { Drawer } from '@mantine/core';
import type { ReactNode } from 'react';
import classes from './parts.module.css';

/** Props of {@link PanelHead}. */
interface PanelHeadProps {
  readonly icon?: ReactNode;
  readonly title: ReactNode;
  readonly titleColor?: string;
  /** The line under the title. */
  readonly details: ReactNode;
}

/** The top of a panel: what it is about. */
const PanelHead = ({ icon, title, titleColor, details }: PanelHeadProps) => (
  <div className={classes.head}>
    {icon}
    <div>
      <Drawer.Title className={classes.title} style={{ color: titleColor }}>{title}</Drawer.Title>
      <div className={classes.details}>{details}</div>
    </div>
  </div>
);

export { PanelHead };
