import { Link } from '@tanstack/react-router';
import wordmark from '../../../../public/forever-farmed-header.svg?raw';
import classes from './header.module.css';
import { HouseControls } from './house-controls.tsx';
import { LanguageControl } from './language-control.tsx';
import { Tabs } from './tabs.tsx';

/** The wordmark is part of the page, so that it doesn't pop in after the rest. */
const WORDMARK = { __html: wordmark };

/** The bar at the top: the wordmark, and what every tab depends on. */
const Header = () => (
  <header className={classes.header}>
    <Link className={classes.brand} to="/" aria-label="Forever Farmed home" dangerouslySetInnerHTML={WORDMARK} />
    <Tabs />
    <div className={classes.controls}>
      <HouseControls />
      <LanguageControl />
    </div>
  </header>
);

export { Header };
