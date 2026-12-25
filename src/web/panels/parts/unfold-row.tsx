import { type ReactNode, useState } from 'react';
import { formatCount } from '../../text/numbers.ts';
import { usePanelVisit } from '../visit.ts';
import { joinRowClasses } from './panel-table.tsx';

/** A list that shows its first rows until the player asks for all of them. */
interface Unfolding {
  readonly isUnfolded: boolean;
  readonly toggle: () => void;
}

/** Props of {@link UnfoldRow}. */
interface UnfoldRowProps {
  readonly unfolding: Unfolding;
  /** What the hidden rows are, such as `6 more bosses`. */
  readonly count: number;
  readonly noun: string;
  /** The class that sets the widths of the table's columns. */
  readonly className: string | undefined;
  /** More about the hidden rows, in the other columns. */
  readonly children?: ReactNode;
}

/** Whether a list of the panel is shown whole, which the panel remembers for the way back. */
const useUnfolding = (list: string): Unfolding => {
  const { notes, takeNote } = usePanelVisit();
  const [isUnfolded, setIsUnfolded] = useState(() => notes.unfolded.has(list));
  const toggle = () => {
    setIsUnfolded(!isUnfolded);
    takeNote(({ unfolded, ...others }) => ({ ...others, unfolded: new Set(isUnfolded ? [...unfolded].filter((name) => name !== list) : [...unfolded, list]) }));
  };
  return { isUnfolded, toggle };
};

/** The row under a list that is cut short. It shows the others, or folds them away again. */
const UnfoldRow = ({ unfolding: { isUnfolded, toggle }, count, noun, className, children }: UnfoldRowProps) => {
  if (count <= 0) return null;
  return (
    <button type="button" className={joinRowClasses(className, { isTotal: true, isUnfold: true })} onClick={toggle}>
      <span>{isUnfolded ? 'Show fewer' : `Show ${formatCount(count)} more ${noun}`}</span>
      {!isUnfolded && children}
    </button>
  );
};

export { UnfoldRow, useUnfolding };
