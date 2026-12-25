import { useDebouncedCallback } from '@mantine/hooks';
import classes from './settings-menu.module.css';

/** Props of {@link NumberSetting}. */
interface NumberSettingProps {
  readonly label: string;
  /** What the setting does, shown on hover. */
  readonly title: string;
  readonly value: number;
  /** A smaller number is ignored. */
  readonly least: number;
  /** A larger number is lowered to this. */
  readonly most: number;
  /** What an empty field means. The field is empty while this is the value. */
  readonly whenEmpty?: { readonly value: number; readonly placeholder: string };
  readonly onChange: (value: number) => void;
}

const PAUSE = 400;

/** A setting that the player types as a number. It changes once the player pauses. */
const NumberSetting = ({ label, title, value, least, most, whenEmpty, onChange }: NumberSettingProps) => {
  const applyText = useDebouncedCallback((text: string) => {
    const typed = text.trim() === '' ? whenEmpty?.value : Number(text);
    if (typed !== undefined && typed >= least) onChange(Math.min(most, typed));
  }, { delay: PAUSE, flushOnUnmount: true });
  return (
    <label className={classes.row} title={title}>
      {label}
      <input
        type="number"
        min={least}
        step="any"
        inputMode="decimal"
        placeholder={whenEmpty?.placeholder}
        defaultValue={value === whenEmpty?.value ? '' : value}
        onChange={(event) => applyText(event.currentTarget.value)}
      />
    </label>
  );
};

export { NumberSetting };
