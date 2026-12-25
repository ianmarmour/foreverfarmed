/** What a panel is about. */
interface PanelView {
  readonly kind: 'mob' | 'item';
  readonly id: number;
}

/** The panel that an address opens, such as `/grinding/mob/7441`, or null when it opens none. */
const readPanelView = (address: string): PanelView | null => {
  const [, tab, kind, id] = address.split('/');
  if (tab !== 'grinding' || (kind !== 'mob' && kind !== 'item')) return null;
  return { kind, id: Number(id) };
};

export { readPanelView };
export type { PanelView };
