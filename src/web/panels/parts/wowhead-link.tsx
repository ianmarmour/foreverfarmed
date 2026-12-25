import classes from './parts.module.css';

/** Props of {@link WowheadLink}. */
interface WowheadLinkProps {
  readonly kind: 'item' | 'npc';
  readonly id: number;
}

const WowheadLink = ({ kind, id }: WowheadLinkProps) => (
  <div className={classes.links}>
    <a href={`https://www.wowhead.com/forever/${kind}=${id}`} target="_blank" rel="noopener">View on Wowhead ↗</a>
  </div>
);

export { WowheadLink };
