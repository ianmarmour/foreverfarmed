import { Link, useRouteContext } from '@tanstack/react-router';
import { TABS, TAB_LIST } from '../../tabs.ts';
import classes from './tabs.module.css';

/** Chooses what to farm. Only Grinding is open to everyone so far, so the others see no tabs. */
const Tabs = () => {
  const { isBeta } = useRouteContext({ from: '__root__' });
  if (!isBeta) return null;
  return (
    <>
      <nav className={classes.tabs} aria-label="What to farm">
        {TAB_LIST.map((tab) => <Link key={tab} to="/$tab" params={{ tab }}>{TABS[tab].name}</Link>)}
      </nav>
      <span className={classes.beta} title="Beta mode: early features are on. Visit ?beta=0 to turn it off.">Beta</span>
    </>
  );
};

export { Tabs };
