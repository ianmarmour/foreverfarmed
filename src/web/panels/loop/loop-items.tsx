import type { GatherLoop } from '../../../domain/loop.ts';
import type { AmountRoll, Profession } from '../../../schema/gathering.ts';
import { Money } from '../../components/money/money.tsx';
import { describeFinds, formatAmount } from '../../gathering/texts.ts';
import { WORDS } from '../../gathering/words.ts';
import { ItemLabel } from '../parts/item-label.tsx';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import { ItemLink } from '../parts/view-links.tsx';
import classes from './loop.module.css';

/** Props of {@link LoopItems}. */
interface LoopItemsProps {
  readonly loop: GatherLoop;
  readonly profession: Profession;
  /** How likely each amount of an item is, by item ID. */
  readonly amounts: ReadonlyMap<number, AmountRoll>;
}

/** An item is left out when an hour gives less of it than this, unless it earns at least a hundredth of the gold. */
const FEW_UNITS = 0.5;
const LEAST_SHARE = 0.01;

/** What an hour on a loop gives, the most valuable first. */
const LoopItems = ({ loop: { name, items, copperPerHour: total, hour: { nodesPerHour } }, profession, amounts }: LoopItemsProps) => {
  const words = WORDS[profession];
  const shown = items.filter(({ unitsPerHour, copperPerHour }) => unitsPerHour >= FEW_UNITS || copperPerHour >= total * LEAST_SHARE);
  return (
    <>
      <h3 className={parts.heading}>{words.items}</h3>
      <PanelTable className={classes.items} headers={[words.item, 'Per Hour', 'Gold / Hour']}>
        {shown.map(({ itemId, unitsPerHour, copperPerHour }) => (
          <ItemLink key={itemId} itemId={itemId} backTo={name} className={joinRowClasses(classes.items, { isLink: true })}>
            <ItemLabel itemId={itemId} note={describeFinds(profession, nodesPerHour.get(itemId) ?? 0, unitsPerHour, amounts.get(itemId) ?? null)} />
            <span>{formatAmount(unitsPerHour)}</span>
            <span className={classes.gold}><Money amount={copperPerHour} /></span>
          </ItemLink>
        ))}
      </PanelTable>
    </>
  );
};

export { LoopItems };
