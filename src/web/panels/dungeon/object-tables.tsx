import type { DungeonFarm, ObjectValue } from '../../../domain/dungeon.ts';
import { Money } from '../../components/money/money.tsx';
import { PanelTable, joinRowClasses } from '../parts/panel-table.tsx';
import parts from '../parts/parts.module.css';
import classes from './dungeon.module.css';

/** Props of {@link ObjectTables}. */
interface ObjectTablesProps {
  readonly farm: DungeonFarm;
}

/** Props of {@link ObjectTable}. */
interface ObjectTableProps {
  /** What the names in the first column are. */
  readonly nameHeader: string;
  readonly objects: readonly ObjectValue[];
  readonly groupSize: number;
}

const ROWS = 8;
const NODE_KINDS = { herb: 'Herb', ore: 'Ore', chest: null, groundLoot: null } as const;

const ObjectTable = ({ nameHeader, objects, groupSize }: ObjectTableProps) => (
  <PanelTable className={classes.objects} headers={[nameHeader, 'How Many', 'Gold Each']}>
    {objects.slice(0, ROWS).map(({ name, kind, count, copperEach }) => (
      <div key={name} className={joinRowClasses(classes.objects)}>
        <span className={classes.name}><b>{name}</b>{NODE_KINDS[kind] && <small>{NODE_KINDS[kind]}</small>}</span>
        <span>{Number(count.toFixed(1))}</span>
        <span className={classes.gold}><Money amount={copperEach / groupSize} /></span>
      </div>
    ))}
  </PanelTable>
);

/** The chests of a dungeon and what grows in it, with what each is worth to one player. */
const ObjectTables = ({ farm: { dungeon, objects, groupSize } }: ObjectTablesProps) => {
  const chests = objects.filter(({ kind, copperEach }) => kind === 'chest' && copperEach > 0);
  const nodes = objects.filter(({ kind }) => NODE_KINDS[kind] !== null);
  const valuedNodes = nodes.filter(({ copperEach }) => copperEach > 0);
  return (
    <>
      <h3 className={parts.heading}>Chests & crates</h3>
      {chests.length > 0
        ? <ObjectTable nameHeader="Name" objects={chests} groupSize={groupSize} />
        : <p className={parts.note}>{dungeon.isCountedFromKills ? "Not known for Forever's new dungeons yet." : 'No chests or crates known here.'}</p>}
      {nodes.length > 0 && <h3 className={parts.heading}>Herb & ore nodes</h3>}
      {valuedNodes.length > 0 && <ObjectTable nameHeader="Node" objects={valuedNodes} groupSize={groupSize} />}
    </>
  );
};

export { ObjectTables };
