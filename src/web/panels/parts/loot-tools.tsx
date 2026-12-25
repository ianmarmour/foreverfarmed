import { useDeferredValue, useState } from 'react';
import { Segments } from '../../components/segments/segments.tsx';
import type { LootOrder } from '../../mobs/loot.ts';
import { usePanelVisit } from '../visit.ts';
import classes from './loot.module.css';

/** Which loot the player wants to see, and in what order. */
interface LootChoice {
  /** What the field shows. */
  readonly text: string;
  /** What the items must match, or an empty text. It follows `text` once the page has time. */
  readonly filter: string;
  readonly order: LootOrder;
  readonly changeText: (text: string) => void;
  readonly changeOrder: (order: LootOrder) => void;
}

/** Props of {@link LootTools}. */
interface LootToolsProps {
  readonly choice: LootChoice;
}

const ORDERS = [{ value: 'value', label: 'By value' }, { value: 'chance', label: 'By chance' }] as const;

/** The player's choice of loot, which the panel remembers for the way back. */
const useLootChoice = (): LootChoice => {
  const { notes, takeNote } = usePanelVisit();
  const [text, setText] = useState(notes.filter);
  const [order, setOrder] = useState(notes.order);
  const changeText = (filter: string) => {
    setText(filter);
    takeNote((others) => ({ ...others, filter }));
  };
  const changeOrder = (chosen: LootOrder) => {
    setOrder(chosen);
    takeNote((others) => ({ ...others, order: chosen }));
  };
  return { text, filter: useDeferredValue(text.trim()), order, changeText, changeOrder };
};

/** Filters and sorts the loot tables of a panel. It stands in the heading of the first one. */
const LootTools = ({ choice: { text, order, changeText, changeOrder } }: LootToolsProps) => (
  <span className={classes.tools}>
    <input type="search" placeholder="Filter items…" aria-label="Filter items" value={text} onChange={(event) => changeText(event.currentTarget.value)} />
    <Segments label="Order" segments={ORDERS} value={order} onChange={changeOrder} />
  </span>
);

export { LootTools, useLootChoice };
export type { LootChoice };
