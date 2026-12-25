import { KILLS } from '../../../domain/loot.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import { matchesItem } from '../../items/search.ts';
import type { MobFarm } from '../../mobs/farms.ts';
import { type LootOrder, type LootRow, listLoot } from '../../mobs/loot.ts';
import { describeRiskyDrops } from '../../mobs/texts.ts';
import { useItems, usePool } from '../../providers/catalog.ts';
import { useNames } from '../../providers/language.tsx';
import { useMarket } from '../../providers/market.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { formatChance } from '../../text/numbers.ts';
import classes from '../parts/loot.module.css';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import { LootLine } from './loot-line.tsx';

/** Props of {@link LootTables}. */
interface LootTablesProps {
  readonly farm: MobFarm;
  readonly order: LootOrder;
  /** What the items must match, or an empty text. */
  readonly filter: string;
}

/** Props of {@link SkinningTable} and {@link LootLines}. */
interface LootLinesProps {
  readonly farm: MobFarm;
  readonly rows: readonly LootRow[];
}

const HEADERS = ['Item', 'Drop Chance', 'Sells / day', 'Gold / Hour'];

/** Kills an hour in the unit that values are in, so that the rows add up to the gold per hour. It is 0 when nobody knows. */
const countKillUnits = ({ killLimit, killsPerHour }: MobFarm): number => (killLimit > 0 ? killsPerHour / KILLS : 0);

const LootLines = ({ farm, rows }: LootLinesProps) => {
  const { book } = useMarket();
  const { findMobName } = useNames();
  const risks = describeRiskyDrops(farm, book);
  if (rows.length === 0) return <div className={joinRowClasses(`${classes.columns} ${classes.empty}`)}><span>No item matches.</span></div>;
  return rows.map((row) => (
    <LootLine key={row.drop.itemId} row={row} mobName={findMobName(farm.mob)} killUnits={countKillUnits(farm)} risk={risks.get(row.drop.itemId)} />
  ));
};

const SkinningTable = ({ farm, rows }: LootLinesProps) => (
  <>
    <h3 className={parts.heading}>Skinning Table</h3>
    <PanelTable className={classes.columns} headers={HEADERS}><LootLines farm={farm} rows={rows} /></PanelTable>
    <p className={parts.note}>
      {useSettings().settings.mobFilters.has('skin')
        ? 'Included in gold per hour.'
        : <>Not in gold per hour: add <b>Include › Skinning</b> under Add filter.</>}
    </p>
  </>
);

/** What a mob drops and what skinning it gives, with the gold an hour of each. */
const LootTables = ({ farm, order, filter }: LootTablesProps) => {
  const { drops, skins } = usePool(farm.mob.id);
  const { book } = useMarket();
  const { minimumChance } = useSettings().settings;
  const items = useItems();
  const names = useNames();
  const rows = listLoot(book, drops, minimumChance, order).filter(({ drop }) => filter === '' || matchesItem(drop.itemId, filter, items, names));
  const killUnits = countKillUnits(farm);
  return (
    <>
      <PanelTable className={classes.columns} headers={HEADERS}>
        <LootLines farm={farm} rows={rows} />
        <div className={joinRowClasses(classes.columns, { isTotal: true })}>
          <span>Raw Gold</span>
          <span />
          <span />
          <span className={classes.gold}>{killUnits > 0 ? <Money amount={farm.mob.coin * KILLS * killUnits} /> : <Dash />}</span>
        </div>
      </PanelTable>
      {minimumChance > 0 && <p className={parts.note}>Only drops of {formatChance(minimumChance)} or more count.</p>}
      {skins.length > 0 && <SkinningTable farm={farm} rows={listLoot(book, skins, minimumChance, 'value')} />}
    </>
  );
};

export { LootTables };
