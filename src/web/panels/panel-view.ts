import { type Tab, isTab } from '../tabs.ts';

/** What a panel is about. */
type PanelView =
  | { readonly kind: 'mob' | 'item'; readonly tab: Tab; readonly id: number }
  | { readonly kind: 'dungeon'; readonly tab: 'dungeons'; readonly name: string };

/** The panel that an address opens, such as `/grinding/mob/7441` or `/dungeons/the-stockade`, or null when it opens none. */
const readPanelView = (address: string): PanelView | null => {
  const [tab = '', kind = '', id = ''] = address.split('/').filter(Boolean);
  if (!isTab(tab) || !kind) return null;
  if ((kind === 'mob' || kind === 'item') && id) return { kind, tab, id: Number(id) };
  return tab === 'dungeons' ? { kind: 'dungeon', tab, name: kind } : null;
};

export { readPanelView };
export type { PanelView };
