import type { BossValue, DungeonFarm } from '../../../domain/dungeon.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { FramedIcon } from '../../components/item-icon/framed-icon.tsx';
import { findQualityColor } from '../../components/item-icon/quality.ts';
import { Money } from '../../components/money/money.tsx';
import { useMobs } from '../../providers/catalog.ts';
import { useItems, useNames } from '../../providers/shared-data.tsx';
import { formatChance } from '../../text/numbers.ts';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import { UnfoldRow, useUnfolding } from '../parts/unfold-row.tsx';
import { MobLink } from '../parts/view-links.tsx';
import classes from './dungeon.module.css';

/** Props of {@link BossTable}. */
interface BossTableProps {
  readonly farm: DungeonFarm;
}

/** Props of {@link BossRow} and {@link BestDrop}. */
interface BossRowProps extends BossTableProps {
  readonly boss: BossValue;
}

const ROWS = 8;
const ICON_SIZE = 20;
/** A boss that is in fewer runs than this isn't in every one. */
const EVERY_RUN = 0.95;
const HEADERS = [
  'Boss',
  {
    text: 'Avg Gold',
    title: 'What this boss is worth to each player a run, on average: its coin split, its items rolled for. A rare or summoned boss counts for as many runs as have it',
  },
  { text: 'Best Drop', title: "The boss's most valuable drop, and your chance of winning it a run (its drop chance, shared by the group's greed rolls)" },
];

const BestDrop = ({ farm: { groupSize }, boss: { bestDrop, count } }: BossRowProps) => {
  const items = useItems();
  const { findItemName } = useNames();
  if (!bestDrop) return <Dash />;
  const { itemId, chance } = bestDrop;
  const name = findItemName(itemId);
  return (
    <>
      <FramedIcon itemId={itemId} size={ICON_SIZE} title={name} /> <b style={{ color: findQualityColor(items.get(itemId)) }}>{name}</b>
      <small>{formatChance((chance * count) / groupSize)} a run</small>
    </>
  );
};

const BossRow = ({ farm, boss }: BossRowProps) => {
  const { mobId, count, copperPerKill } = boss;
  const mob = useMobs().get(mobId);
  const { findMobName } = useNames();
  return (
    <MobLink mobId={mobId} backTo={farm.name} className={joinRowClasses(classes.bosses, { isLink: true })}>
      <span className={classes.name}><b>{mob ? findMobName(mob) : mobId}</b>{count < EVERY_RUN && <small>{formatChance(count * 100)} of runs</small>}</span>
      <span className={classes.gold}><Money amount={(copperPerKill * count) / farm.groupSize} /></span>
      <span className={classes.drop}><BestDrop farm={farm} boss={boss} /></span>
    </MobLink>
  );
};

/** What each boss of a dungeon is worth, the best first. */
const BossTable = ({ farm }: BossTableProps) => {
  const unfolding = useUnfolding('bosses');
  const { bosses } = farm;
  return (
    <>
      <h3 className={parts.heading}>Boss value</h3>
      {bosses.length === 0 && <p className={parts.note}>No bosses known here yet.</p>}
      {bosses.length > 0 && (
        <PanelTable className={classes.bosses} headers={HEADERS}>
          {(unfolding.isUnfolded ? bosses : bosses.slice(0, ROWS)).map((boss) => <BossRow key={boss.mobId} farm={farm} boss={boss} />)}
          <UnfoldRow unfolding={unfolding} count={bosses.length - ROWS} noun="bosses" className={classes.bosses} />
        </PanelTable>
      )}
    </>
  );
};

export { BossTable };
