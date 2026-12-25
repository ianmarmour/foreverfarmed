import { KILLS } from '../../../domain/loot.ts';
import type { Drop } from '../../../schema/mob.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import type { LootRow } from '../../mobs/loot.ts';
import { useItems } from '../../providers/catalog.ts';
import { useMarket } from '../../providers/market.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { formatChance, formatCount } from '../../text/numbers.ts';
import { ItemLabel } from '../parts/item-label.tsx';
import classes from '../parts/loot.module.css';
import { joinRowClasses } from '../parts/panel-table.tsx';
import { ItemLink } from '../parts/view-links.tsx';

/** Props of {@link LootLine}. */
interface LootLineProps {
  readonly row: LootRow;
  /** The mob that drops it. */
  readonly mobName: string;
  /** How many times 100 kills an hour has, or 0 when nobody knows. */
  readonly killUnits: number;
  /** Why it makes the mob's gold less certain. */
  readonly risk: string | undefined;
}

/** Props of {@link DropValue}. */
interface DropValueProps {
  readonly row: LootRow;
  readonly killUnits: number;
}

const describeDrop = ({ isQuestOnly, isRateUnknown, isRough }: Drop): string | null => {
  if (isQuestOnly) return 'A quest item: only drops while on the quest';
  if (isRateUnknown) return 'Listed as a drop by Forever databases, but nobody has recorded one yet, so the chance is unknown';
  return isRough ? 'Measured from fewer than 10 looted corpses: a rough figure for now' : null;
};

const DropValue = ({ row: { drop, earnings }, killUnits }: DropValueProps) => {
  const vendorPrice = useItems().get(drop.itemId)?.vendorPrice ?? 0;
  if (drop.isQuestOnly) return <Dash />;
  return (
    <>
      {killUnits > 0 && <Money amount={earnings.total * killUnits} />}
      {killUnits === 0 && (earnings.total >= 1 ? <><Money amount={earnings.total / KILLS} /><small>a kill</small></> : <Dash />)}
      {earnings.fromAuctions === 0 && <small>{vendorPrice > 0 ? 'vendor' : 'no vendor price'}</small>}
    </>
  );
};

/** One item that a mob drops: how often, how well it sells, and the gold an hour that it adds. */
const LootLine = ({ row, mobName, killUnits, risk }: LootLineProps) => {
  const { drop, earnings, isLeftOut } = row;
  const { minimumChance } = useSettings().settings;
  const sold = useMarket().book.listings.get(drop.itemId)?.unitsSoldPerDay ?? 0;
  const leftOut = isLeftOut ? `Under your Minimum Drop Percent (${formatChance(minimumChance)}): not counted in gold per hour` : null;
  const title = [describeDrop(drop), risk, leftOut].filter(Boolean).join('\n');
  const className = joinRowClasses(classes.columns, { isLink: true, isFaded: earnings.total < 1 || isLeftOut, isMarked: risk !== undefined });
  return (
    <ItemLink itemId={drop.itemId} backTo={mobName} className={className} title={title || undefined}>
      <ItemLabel itemId={drop.itemId} />
      <span>{formatChance(drop.chance)}</span>
      <span>{sold > 0 ? formatCount(sold) : <Dash />}</span>
      <span className={classes.gold}><DropValue row={row} killUnits={killUnits} /></span>
    </ItemLink>
  );
};

export { LootLine };
