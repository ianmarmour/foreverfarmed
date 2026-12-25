import { type Choice, Dropdown } from '../dropdown/dropdown.tsx';
import classes from './settings-menu.module.css';

/** Props of {@link ChoiceSetting}. */
interface ChoiceSettingProps<Value extends string | number> {
  readonly label: string;
  /** What the setting does, shown on hover. */
  readonly title: string;
  readonly choices: readonly Choice<Value>[];
  readonly value: Value;
  readonly isWide?: boolean;
  readonly onChange: (value: Value) => void;
}

/** A setting with a few choices. */
const ChoiceSetting = <Value extends string | number>({ label, title, choices, value, isWide = false, onChange }: ChoiceSettingProps<Value>) => (
  <label className={classes.row} title={title}>
    {label}
    <Dropdown className={isWide ? classes.wideSelect : undefined} choices={choices} value={value} onChange={onChange} />
  </label>
);

export { ChoiceSetting };
