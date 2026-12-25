import type { ReactNode } from 'react';
import classes from './footer.module.css';

/** Props of {@link Source}. */
interface SourceProps {
  readonly href: string;
  readonly children: ReactNode;
}

const HEART = 'M12 21.2 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5L12 21.2z';

/** A link to another site. */
const Source = ({ href, children }: SourceProps) => <a href={href} target="_blank" rel="noopener">{children}</a>;

/** Credits the sources of the data. */
const Footer = () => (
  <footer className={classes.footer}>
    <p>
      Prices from the Blizzard Battle.net API, refreshed every hour when Blizzard publishes. Loot data: WoW Forever client tables
      via <Source href="https://wago.tools">wago.tools</Source>; drop counts
      by <Source href="https://github.com/valcheffnet/DropTables">Forever Drop Tables contributors</Source> (CC BY-SA 4.0); herbs a pick
      from <Source href="https://efficient.games">Efficient Games</Source>' <Source href="https://github.com/JIVESCORP/eg-link-output-wowf">EG Link</Source> (<Source href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Source>); <Source href="https://github.com/Questie/QuestieDB">QuestieDB</Source> (GPL-3.0); <Source href="https://github.com/zmarotrix/NorgannonDB">NorgannonDB</Source> (GPL-3.0); <Source href="https://github.com/ATTWoWAddon/AllTheThings">AllTheThings</Source> (MIT); <Source href="https://github.com/cmangos/classic-db">CMaNGOS</Source> (GPL-3.0);
      node positions in Forever's new zones: <Source href="https://github.com/Nevcairiel/GatherMate2_Data">GatherMate2_Data</Source> (kagaro,
      Xinhuan, Spinx, Marrtin).
    </p>
    <p>
      Forever Farmed is a fan project, not affiliated with or endorsed by Blizzard Entertainment. World of Warcraft and related names
      are trademarks of Blizzard Entertainment, Inc.
    </p>
    <p className={classes.links}>
      <a className={classes.sponsor} href="https://github.com/sponsors/ianmarmour?frequency=one-time&sponsor=ianmarmour" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="#db61a2" d={HEART} /></svg>
        Sponsor this project
      </a>
    </p>
  </footer>
);

export { Footer };
