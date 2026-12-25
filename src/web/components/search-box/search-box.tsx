import { useDebouncedCallback, useWindowEvent } from '@mantine/hooks';
import { useRef } from 'react';
import classes from './search-box.module.css';

/** Props of {@link SearchBox}. */
interface SearchBoxProps {
  readonly placeholder: string;
  /** Called with the text once the player pauses. */
  readonly onSearch: (text: string) => void;
}

const PAUSE = 120;

/** The search field above a board. The `/` key goes to it. */
const SearchBox = ({ placeholder, onSearch }: SearchBoxProps) => {
  const input = useRef<HTMLInputElement>(null);
  const search = useDebouncedCallback((text: string) => onSearch(text.trim()), PAUSE);
  useWindowEvent('keydown', (event) => {
    if (event.key !== '/' || document.activeElement?.tagName === 'INPUT') return;
    event.preventDefault();
    input.current?.focus();
  });
  return (
    <label className={classes.search}>
      <span className={classes.label}>Search</span>
      <input ref={input} type="search" placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(event) => search(event.currentTarget.value)} />
      <kbd>/</kbd>
    </label>
  );
};

export { SearchBox };
