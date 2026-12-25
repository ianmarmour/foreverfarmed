import { type Tab, isTab } from '../tabs.ts';

/** What a panel is about. */
interface PanelView {
  readonly kind: 'mob' | 'item';
  /** The tab behind it. */
  readonly tab: Tab;
  readonly id: number;
}

/** The panel that an address opens, such as `/grinding/mob/7441`, or null when it opens none. */
const readPanelView = (address: string): PanelView | null => {
  const [tab = '', kind = '', id = ''] = address.split('/').filter(Boolean);
  return isTab(tab) && (kind === 'mob' || kind === 'item') && id ? { kind, tab, id: Number(id) } : null;
};

export { readPanelView };
export type { PanelView };
