// The columns of the Grinding board.
import { createColumnHelper } from '@tanstack/react-table';
import { Badge } from '../../components/badge/badge.tsx';
import { RankBadge } from '../../components/badge/rank-badge.tsx';
import { ALPHABETICAL, type BoardFeatures, LARGEST_FIRST, RANK_COLUMN, SMALLEST_FIRST } from '../../components/board/columns.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { FramedIcon } from '../../components/item-icon/framed-icon.tsx';
import { Money } from '../../components/money/money.tsx';
import type { MobFarm } from '../../mobs/farms.ts';
import { describePace, describeRisks, describeUnknownRespawn, formatLevels, formatRespawn } from '../../mobs/texts.ts';
import { useNames } from '../../providers/language.tsx';
import { useMarket } from '../../providers/market.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { formatChance, formatCount } from '../../text/numbers.ts';
import classes from './grinding.module.css';

/** A row of the Grinding board. */
interface MobEntry {
  readonly farm: MobFarm;
  /** The mob's name in the player's language. */
  readonly name: string;
}

/** Props of the cells below. */
interface MobCellProps {
  readonly entry: MobEntry;
}

/** Instances, and mobs that nobody has timed, come after every known respawn. */
const INSTANCE_RESPAWN = 1e9;
const UNKNOWN_RESPAWN = 1e8;

const findRespawnOrder = ({ mob }: MobFarm): number =>
  mob.placeKind === 'dungeon' || mob.placeKind === 'raid' ? INSTANCE_RESPAWN : (mob.respawnSeconds ?? UNKNOWN_RESPAWN);

const findAuctionShare = ({ value }: MobFarm): number => (value.total === 0 ? 0 : value.fromAuctions / value.total);

const MobCell = ({ entry: { farm: { mob }, name } }: MobCellProps) => (
  <>
    <b title={name}>{name}</b>
    <small>
      Level {formatLevels(mob)}
      <RankBadge rank={mob.rank} />
      {mob.isFactionNpc && <Badge color="blue">Faction NPC</Badge>}
      {mob.isEventOnly && <Badge color="gray">Event</Badge>}
    </small>
  </>
);

const GoldCell = ({ entry: { farm } }: MobCellProps) => {
  const { damagePerSecond } = useSettings().settings;
  const risks = describeRisks(farm, useMarket().book, useNames());
  return (
    <span title={farm.killLimit > 0 ? describePace(farm, damagePerSecond) : undefined}>
      <Money amount={farm.killLimit > 0 ? farm.copperPerHour : null} isGoldOnly />
      {risks && <span className={classes.warning} title={risks}>⚠</span>}
    </span>
  );
};

const TopDropsCell = ({ entry: { farm } }: MobCellProps) => {
  const { findItemName } = useNames();
  const { topDrops } = farm.value;
  if (topDrops.length === 0) return <Dash />;
  return (
    <div className={classes.icons}>
      {topDrops.map(({ itemId, chance }) => <FramedIcon key={itemId} itemId={itemId} size={28} title={`${findItemName(itemId)}: ${formatChance(chance)} drop`} />)}
    </div>
  );
};

const RespawnCell = ({ entry: { farm: { mob } } }: MobCellProps) =>
  formatRespawn(mob) ?? <Dash title={describeUnknownRespawn(mob)}>?</Dash>;

const helper = createColumnHelper<BoardFeatures, MobEntry>();

const MOB_COLUMNS = helper.columns([
  helper.display(RANK_COLUMN),
  helper.accessor('name', {
    ...ALPHABETICAL,
    id: 'name',
    header: 'Mob',
    cell: ({ row }) => <MobCell entry={row.original} />,
    meta: { cellClassName: classes.mob, isLeft: true, placeholder: [150, 80] },
  }),
  helper.accessor(({ farm }) => farm.copperPerHour, {
    ...LARGEST_FIRST,
    id: 'gold',
    header: 'Gold / hour',
    cell: ({ row }) => <GoldCell entry={row.original} />,
    meta: { className: classes.gold, placeholder: [48] },
  }),
  helper.accessor(({ farm }) => findAuctionShare(farm), {
    ...LARGEST_FIRST,
    id: 'share',
    header: 'AH share',
    cell: ({ row: { original: { farm } } }) => (farm.value.total > 0 ? `${Math.round(findAuctionShare(farm) * 100)}%` : '—'),
    meta: { className: classes.share, placeholder: [34] },
  }),
  helper.accessor(({ farm }) => farm.mob.place, { ...ALPHABETICAL, id: 'place', header: 'Location', meta: { className: classes.place, isLeft: true, placeholder: [120] } }),
  helper.display({
    id: 'drops',
    header: 'Top drops',
    cell: ({ row }) => <TopDropsCell entry={row.original} />,
    meta: { className: classes.drops, isLeft: true, placeholder: [96] },
  }),
  helper.accessor(({ farm }) => farm.mob.dropCount, {
    ...LARGEST_FIRST,
    id: 'pool',
    header: 'Loot table',
    cell: ({ getValue }) => <>{formatCount(getValue())}<small>items</small></>,
    meta: { className: classes.pool, placeholder: [30] },
  }),
  helper.accessor(({ farm }) => farm.mob.spawnCount, {
    ...LARGEST_FIRST,
    id: 'spawns',
    header: 'Spawns',
    cell: ({ getValue }) => (getValue() > 0 ? formatCount(getValue()) : <Dash />),
    meta: { className: classes.spawns, placeholder: [16] },
  }),
  helper.accessor(({ farm }) => findRespawnOrder(farm), {
    ...SMALLEST_FIRST,
    id: 'respawn',
    header: 'Respawn',
    cell: ({ row }) => <RespawnCell entry={row.original} />,
    meta: { className: classes.respawn, placeholder: [36] },
  }),
]);

const MOB_SORTING = [{ id: 'gold', desc: true }];

export { MOB_COLUMNS, MOB_SORTING };
export type { MobEntry };
