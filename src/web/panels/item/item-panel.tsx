import { CatchBoundary } from '@tanstack/react-router';
import type { Item } from '../../../schema/item.ts';
import { ItemIcon } from '../../components/item-icon/item-icon.tsx';
import { findQualityColor } from '../../components/item-icon/quality.ts';
import { WhenReady } from '../../components/when-ready/when-ready.tsx';
import { describeHouse } from '../../houses/houses.ts';
import { findListing } from '../../items/listing.ts';
import { Nothing, getResetKey } from '../../layout/problem/problem.tsx';
import { useCategoryNames, useItems } from '../../providers/catalog.ts';
import { useNames } from '../../providers/language.tsx';
import { useMarket } from '../../providers/market.tsx';
import { PanelHead } from '../parts/panel-head.tsx';
import parts from '../parts/parts.module.css';
import { WowheadLink } from '../parts/wowhead-link.tsx';
import classes from './item.module.css';
import { ItemPrices } from './item-prices.tsx';
import { ItemTooltip } from './item-tooltip.tsx';
import { MarketStats } from './market-stats.tsx';
import { PriceChart } from './price-chart.tsx';
import { SourceTable } from './source-table.tsx';

/** Props of {@link ItemPanel}. */
interface ItemPanelProps {
  readonly itemId: number;
  /** Whether it was open before, so that its files are here. */
  readonly isRevisit: boolean;
}

/** Props of {@link ItemDetails}. */
interface ItemDetailsProps {
  readonly item: Item;
}

const ICON_SIZE = 56;

/** The line under an item's name. Its last part goes when the item has a tooltip, which says the same. */
const ItemDetails = ({ item: { category, isNew, bindsOnPickup, requiredLevel } }: ItemDetailsProps) => {
  const limits = [bindsOnPickup && 'Binds when picked up', requiredLevel > 0 && `Requires level ${requiredLevel}`].filter(Boolean);
  return (
    <>
      {[useCategoryNames().get(category) ?? '', describeHouse(useMarket().house), isNew && 'New in Forever'].filter((part) => part !== false).join(' · ')}
      {limits.length > 0 && <span className={classes.limits}> · {limits.join(' · ')}</span>}
    </>
  );
};

/** Everything about one item: its prices, how well it sells, and where it comes from. */
const ItemPanel = ({ itemId, isRevisit }: ItemPanelProps) => {
  const item = useItems().get(itemId);
  const { prices, book } = useMarket();
  const { language, findItemName } = useNames();
  if (!item) return <p className={parts.loading}>There is no item with this number.</p>;
  const listing = findListing(book, itemId);
  return (
    <>
      <PanelHead icon={<ItemIcon itemId={itemId} size={ICON_SIZE} />} title={findItemName(itemId)} titleColor={findQualityColor(item)} details={<ItemDetails item={item} />} />
      <CatchBoundary getResetKey={getResetKey} errorComponent={Nothing}>
        <WhenReady isReady={isRevisit}><ItemTooltip itemId={itemId} /></WhenReady>
      </CatchBoundary>
      <ItemPrices item={item} listing={listing} />
      {listing.priceHistory.some((price) => price !== null) && (
        <>
          <h3 className={parts.heading}>Price History</h3>
          <PriceChart times={prices.historyTimes} listing={listing} />
        </>
      )}
      <MarketStats listing={listing} hours={prices.historyTimes.length} />
      <h3 className={parts.heading}>Drop Sources</h3>
      <SourceTable origin={item.origin} />
      {language !== 'en' && <div className={classes.english}><span>en</span><div>{item.name}</div></div>}
      <WowheadLink kind="item" id={itemId} />
    </>
  );
};

export { ItemPanel };
