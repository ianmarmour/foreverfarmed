import { type GatherSource, type ItemOrigin, type MobSource, isMobSource } from '../../../schema/item.ts';
import { Badge } from '../../components/badge/badge.tsx';
import { RankBadge } from '../../components/badge/rank-badge.tsx';
import { Dash } from '../../components/dash/dash.tsx';
import { formatLevels } from '../../mobs/texts.ts';
import { useMobs } from '../../providers/catalog.ts';
import { useNames } from '../../providers/shared-data.tsx';
import { formatChance } from '../../text/numbers.ts';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import { MobLink } from '../parts/view-links.tsx';
import classes from './source-table.module.css';

/** Props of {@link SourceTable}. */
interface SourceTableProps {
  readonly origin: ItemOrigin;
}

/** Props of {@link MobRow}. */
interface MobRowProps {
  readonly source: MobSource;
}

/** Props of {@link GatherRow}. */
interface GatherRowProps {
  readonly source: GatherSource;
}

const HEADERS = ['Source', 'Location', 'Drop Chance'];
const GATHER_NAMES: Readonly<Record<GatherSource['kind'], string>> = { herbalism: 'Herbalism', mining: 'Mining', fishing: 'Fishing' };

/** A mob that drops the item or gives it when skinned. A click opens the mob. */
const MobRow = ({ source: { mobId, kind, chance, isPoorFarm } }: MobRowProps) => {
  const mob = useMobs().get(mobId);
  const { findMobName } = useNames();
  return (
    <MobLink mobId={mobId} className={joinRowClasses(classes.columns, { isLink: true, isFaded: isPoorFarm })}>
      <span className={classes.source}>
        <b>{mob ? findMobName(mob) : `NPC #${mobId}`}</b>
        <small>
          Level {mob ? formatLevels(mob) : '?'}
          {mob && <RankBadge rank={mob.rank} />}
          {kind === 'skinning' && <Badge color="gray">Skinning</Badge>}
        </small>
      </span>
      <span className={classes.place}>{mob?.place || <Dash />}</span>
      <span>{formatChance(chance)}</span>
    </MobLink>
  );
};

/** A plant, a vein, or water that gives the item. */
const GatherRow = ({ source: { kind, name, place, skill, chance } }: GatherRowProps) => (
  <div className={joinRowClasses(classes.columns)}>
    <span className={classes.source}>
      <b>{name || (kind === 'fishing' ? 'Open water' : '')}</b>
      <small>
        {skill > 0 && `Skill ${skill}`}
        <Badge color="gray">{GATHER_NAMES[kind]}</Badge>
      </small>
    </span>
    <span className={classes.place}>{place || <Dash />}</span>
    <span>{formatChance(chance)}</span>
  </div>
);

const describeMissingSources = (origin: ItemOrigin): string => {
  if (origin === 'unknown') return 'New in WoW Forever, and nobody has recorded where it drops yet.';
  if (origin === 'vendor') return 'Vendors sell it with unlimited stock, so farming it makes no sense.';
  return "No mob, node or fishing spot gives it. It's crafted, disenchanted, or comes from a quest or container.";
};

/** Where an item comes from, the best sources first. */
const SourceTable = ({ origin }: SourceTableProps) => {
  if (typeof origin === 'string' || origin.length === 0) return <p className={parts.note}>{describeMissingSources(origin)}</p>;
  return (
    <PanelTable className={classes.columns} headers={HEADERS}>
      {origin.map((source, index) => (isMobSource(source) ? <MobRow key={index} source={source} /> : <GatherRow key={index} source={source} />))}
    </PanelTable>
  );
};

export { SourceTable };
