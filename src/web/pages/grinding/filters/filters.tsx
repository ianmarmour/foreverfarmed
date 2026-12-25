import { useDisclosure } from '@mantine/hooks';
import { Popup } from '../../../components/popup/popup.tsx';
import { type MobFilterId, findFilter } from '../../../mobs/filters.ts';
import { useSettings } from '../../../providers/settings.tsx';
import { FilterMenu } from './filter-menu.tsx';
import classes from './filters.module.css';

/** Props of {@link Chip}. */
interface ChipProps {
  readonly id: MobFilterId;
  readonly onRemove: () => void;
}

const isQuiet = (id: MobFilterId): boolean => findFilter(id).isQuiet ?? false;

const Chip = ({ id, onRemove }: ChipProps) => {
  const { chip, label } = findFilter(id);
  return <button className={classes.chip} type="button" title="Remove this filter" onClick={onRemove}>{chip ?? label}<span aria-hidden="true">✕</span></button>;
};

/** The chosen filters of the Grinding board, and the menu to choose them from. */
const Filters = () => {
  const { settings: { mobFilters }, changeSettings } = useSettings();
  const [isOpen, { toggle, close }] = useDisclosure();
  const changeFilters = (ids: readonly MobFilterId[]): void => changeSettings({ mobFilters: new Set(ids) });
  const chosen = [...mobFilters];
  const chips = chosen.filter((id) => !isQuiet(id));
  const toggleFilter = (id: MobFilterId): void => changeFilters(mobFilters.has(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);
  const list = (
    <div className={classes.chips}>
      {chips.map((id) => <Chip key={id} id={id} onRemove={() => toggleFilter(id)} />)}
      <button className={classes.add} type="button" aria-expanded={isOpen} onClick={toggle}>+ Add filter</button>
      {chips.length > 1 && <button className={classes.clear} type="button" onClick={() => changeFilters(chosen.filter(isQuiet))}>Clear all</button>}
    </div>
  );
  return (
    <div className={classes.filters}>
      <Popup target={list} position="bottom-start" isOpen={isOpen} onClose={close} className={classes.menu}>
        <FilterMenu chosen={mobFilters} onToggle={toggleFilter} />
      </Popup>
    </div>
  );
};

export { Filters };
