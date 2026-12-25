import type { DungeonFarm } from '../../../domain/dungeon.ts';
import { sumBy } from '../../../domain/statistics.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import { type PoolRow, calculateHourlyShare, listPool } from '../../dungeons/loot.ts';
import { formatUnits } from '../../dungeons/texts.ts';
import { matchesItem } from '../../items/search.ts';
import { useItems } from '../../providers/catalog.ts';
import { useNames } from '../../providers/language.tsx';
import { useMarket } from '../../providers/market.tsx';
import { formatCount } from '../../text/numbers.ts';
import { ItemLabel } from '../parts/item-label.tsx';
import { type LootChoice, LootTools, useLootChoice } from '../parts/loot-tools.tsx';
import loot from '../parts/loot.module.css';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import { UnfoldRow, useUnfolding } from '../parts/unfold-row.tsx';
import { ItemLink } from '../parts/view-links.tsx';

/** Props of {@link DropPools}. */
interface DropPoolsProps {
  readonly farm: DungeonFarm;
}

/** Props of {@link DropPool}. */
interface DropPoolProps extends DropPoolsProps {
  readonly pool: 'boss' | 'trash';
  readonly choice: LootChoice;
}

/** Props of {@link PoolLine}. */
interface PoolLineProps extends DropPoolsProps {
  readonly row: PoolRow;
}

const ROWS = 60;
const HEADERS = ['Item', 'A Run', 'Sells / Day', 'Gold / Hour'];

/** One item of a dungeon's combined loot: how many a run gives, how well it sells, and the gold an hour that it adds. */
const PoolLine = ({ farm, row: { itemId, units, copper } }: PoolLineProps) => {
  const sold = useMarket().book.listings.get(itemId)?.unitsSoldPerDay ?? 0;
  const vendorPrice = useItems().get(itemId)?.vendorPrice ?? 0;
  return (
    <ItemLink itemId={itemId} backTo={farm.name} className={joinRowClasses(loot.columns, { isLink: true, isFaded: copper < 1 })}>
      <ItemLabel itemId={itemId} />
      <span>{formatUnits(units)}</span>
      <span>{sold > 0 ? formatCount(sold) : <Dash />}</span>
      <span className={loot.gold}>
        {copper >= 1 ? <Money amount={calculateHourlyShare(farm, copper)} /> : <Dash />}
        {sold === 0 && copper > 0 && <small>{vendorPrice > 0 ? 'vendor' : 'no vendor price'}</small>}
      </span>
    </ItemLink>
  );
};

/** Everything that a dungeon's bosses, or its other mobs, drop in a run. */
const DropPool = ({ farm, pool, choice: { filter, order } }: DropPoolProps) => {
  const { book } = useMarket();
  const items = useItems();
  const names = useNames();
  const unfolding = useUnfolding(pool);
  const rows = listPool(book, farm.drops[pool], order).filter(({ itemId }) => filter === '' || matchesItem(itemId, filter, items, names));
  return (
    <PanelTable className={loot.columns} headers={HEADERS}>
      {(unfolding.isUnfolded ? rows : rows.slice(0, ROWS)).map((row) => <PoolLine key={row.itemId} farm={farm} row={row} />)}
      {rows.length === 0 && <div className={joinRowClasses(`${loot.columns} ${loot.empty}`)}><span>No item matches.</span></div>}
      <UnfoldRow unfolding={unfolding} count={rows.length - ROWS} noun="items" className={loot.columns}>
        <span />
        <span />
        <span className={loot.gold}><Money amount={calculateHourlyShare(farm, sumBy(rows.slice(ROWS), ({ copper }) => copper))} /></span>
      </UnfoldRow>
    </PanelTable>
  );
};

/** The loot of a dungeon's bosses and of its trash, to filter and to sort. */
const DropPools = ({ farm }: DropPoolsProps) => {
  const choice = useLootChoice();
  return (
    <>
      <h3 className={parts.heading}>Boss pool <LootTools choice={choice} /></h3>
      <DropPool farm={farm} pool="boss" choice={choice} />
      <h3 className={parts.heading}>Trash pool</h3>
      <DropPool farm={farm} pool="trash" choice={choice} />
    </>
  );
};

export { DropPools };
