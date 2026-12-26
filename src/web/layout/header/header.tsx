import { Link } from '@tanstack/react-router';
import wordmark from '../../icons/forever-farmed-header.svg';
import classes from './header.module.css';
import { HouseControls } from './house-controls.tsx';
import { LanguageControl } from './language-control.tsx';
import { Tabs } from './tabs.tsx';

/** The bar at the top: the wordmark, and what every tab depends on. */
const Header = () => (
  <header className={classes.header}>
    <Link className={classes.brand} to="/" aria-label="Forever Farmed home">
      {/* index.html shows the same file until the script has started, so it is here at once. */}
      <img src={wordmark} alt="" width={200} height={36} decoding="sync" />
    </Link>
    <Tabs />
    <div className={classes.controls}>
      <HouseControls />
      <LanguageControl />
    </div>
  </header>
);

export { Header };
