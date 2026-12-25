import { MOB_FILTER_IDS, type MobFilterId, findFilter } from '../../../mobs/filters.ts';
import classes from './filters.module.css';

/** Props of {@link FilterMenu}. */
interface FilterMenuProps {
  readonly chosen: ReadonlySet<MobFilterId>;
  readonly onToggle: (id: MobFilterId) => void;
}

const GROUPS = [...Map.groupBy(MOB_FILTER_IDS, (id) => findFilter(id).group)];

/** Every filter under the heading of its group. */
const FilterMenu = ({ chosen, onToggle }: FilterMenuProps) =>
  GROUPS.map(([group, ids]) => (
    <div key={group} className={classes.group}>
      <div className={classes.heading}>{group}</div>
      {ids.map((id) => (
        <button key={id} className={classes.option} type="button" aria-pressed={chosen.has(id)} onClick={() => onToggle(id)}>{findFilter(id).label}</button>
      ))}
    </div>
  ));

export { FilterMenu };
