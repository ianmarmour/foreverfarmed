import classes from './settings-menu.module.css';

/** One choice of {@link ChoiceSetting}. */
interface Choice<Value extends string | number> {
  readonly value: Value;
  readonly label: string;
}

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
const ChoiceSetting = <Value extends string | number>({ label, title, choices, value, isWide = false, onChange }: ChoiceSettingProps<Value>) => {
  const choose = (index: number): void => {
    const choice = choices[index];
    if (choice) onChange(choice.value);
  };
  return (
    <label className={classes.row} title={title}>
      {label}
      <select className={isWide ? classes.wideSelect : undefined} value={value} onChange={(event) => choose(event.currentTarget.selectedIndex)}>
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </label>
  );
};

export { ChoiceSetting };
export type { Choice };
