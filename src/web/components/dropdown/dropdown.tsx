import { NativeSelect } from '@mantine/core';
import classes from './dropdown.module.css';

/** One choice of a {@link Dropdown}. */
interface Choice<Value extends string | number> {
  readonly value: Value;
  readonly label: string;
}

/** Props of {@link Dropdown}. */
interface DropdownProps<Value extends string | number> {
  /** Its name for screen readers, when no label is around it. */
  readonly name?: string;
  readonly choices: readonly Choice<Value>[];
  readonly value: Value;
  readonly className?: string | undefined;
  readonly onChange: (value: Value) => void;
}

/** The browser's own menu, which works best with a finger and a keyboard, in a field with the site's arrow. */
const Dropdown = <Value extends string | number>({ name, choices, value, className, onChange }: DropdownProps<Value>) => {
  const choose = (index: number): void => {
    const choice = choices[index];
    if (choice) onChange(choice.value);
  };
  return (
    <NativeSelect
      aria-label={name}
      value={value}
      onChange={(event) => choose(event.currentTarget.selectedIndex)}
      classNames={{ wrapper: classes.dropdown, input: [classes.field, className].filter(Boolean).join(' '), section: classes.arrow }}
      rightSection={<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>}
    >
      {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </NativeSelect>
  );
};

export { Dropdown };
export type { Choice };
