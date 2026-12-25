// A visit of a panel: what the address asked for, and what the player did there.
import { createContext } from 'react';
import type { LootOrder } from '../mobs/loot.ts';
import { useFilledContext } from '../providers/context.ts';
import type { Tab } from '../tabs.ts';

/** What a panel looked like when the player left it, so that it looks the same on the way back. */
interface PanelNotes {
  /** How far it was scrolled, in pixels. */
  readonly scrollTop: number;
  /** What the player typed to filter the loot. */
  readonly filter: string;
  readonly order: LootOrder;
  /** The lists that were shown whole. */
  readonly unfolded: ReadonlySet<string>;
}

/** One entry of the browser's history that opens a panel. */
interface PanelVisit {
  /** The tab that the panel is over. Its links stay on that tab. */
  readonly tab: Tab;
  /** Whether the panel was open at this entry before, so that its files are here. */
  readonly isRevisit: boolean;
  /** What the panel starts with. */
  readonly notes: PanelNotes;
  readonly takeNote: (change: (notes: PanelNotes) => PanelNotes) => void;
}

const FIRST_NOTES: PanelNotes = { scrollTop: 0, filter: '', order: 'value', unfolded: new Set() };

const PanelVisitContext = createContext<PanelVisit | null>(null);
const usePanelVisit = (): PanelVisit => useFilledContext(PanelVisitContext, 'PanelHost');

export { FIRST_NOTES, PanelVisitContext, usePanelVisit };
export type { PanelNotes, PanelVisit };
