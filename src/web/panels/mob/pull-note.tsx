import { Money } from '../../components/money/money.tsx';
import type { MobFarm } from '../../mobs/farms.ts';
import { describeOwnDamage, describeSkippedSpawns, findFollowers } from '../../mobs/pull-texts.ts';
import { useMobs, usePulls } from '../../providers/catalog.ts';
import { useNames } from '../../providers/language.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { formatDuration } from '../../text/time.ts';
import classes from '../parts/parts.module.css';

/** Props of {@link PullNote} and {@link FollowerNote}. */
interface PullNoteProps {
  readonly farm: MobFarm;
}

/** What the mobs that come along cost, and what they add. */
const FollowerNote = ({ farm: { mob, company } }: PullNoteProps) => {
  const { mobIds, kindCount, hasElites } = findFollowers(mob, usePulls());
  const mobs = useMobs();
  const { findMobName } = useNames();
  const known = mobIds.flatMap((mobId) => mobs.get(mobId) ?? []).map(findMobName);
  return (
    <>
      About {formatDuration(company.seconds)} of each kill is other mobs that come too
      {known.length > 0 && `: ${known.join(', ')}${kindCount > known.length ? ' and others' : ''}`}
      {hasElites && ', elites included'}
      {' (killed and looted'}
      {company.copper > 0 && <>, +<Money amount={company.copper} /> a kill</>}
      ; they respawn in about 5 minutes).
    </>
  );
};

/** What fighting a mob takes: when it hits hard, and when others join. */
const PullNote = ({ farm }: PullNoteProps) => {
  const { settings } = useSettings();
  const warnings = [describeOwnDamage(farm, settings), describeSkippedSpawns(farm, settings)].filter((warning) => warning !== null).join(' ');
  const hasFollowers = farm.company.seconds >= 1;
  if (warnings === '' && !hasFollowers) return null;
  return (
    <p className={classes.note}>
      {warnings}
      {warnings !== '' && hasFollowers && ' '}
      {hasFollowers && <FollowerNote farm={farm} />}
    </p>
  );
};

export { PullNote };
