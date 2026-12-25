// The tabs of the page, and which one it was last on.
import type { PageStorage } from './providers/storage.ts';

/** Every tab in the order of the header. Its key is its address, and `savedAs` is what the browser remembers it by. */
const TABS = {
  grinding: { name: 'Grinding', savedAs: 'grind' },
  dungeons: { name: 'Dungeons', savedAs: 'dung' },
  herbing: { name: 'Herbing', savedAs: 'herb' },
  mining: { name: 'Mining', savedAs: 'mine' },
} as const;

/** A tab of the page. */
type Tab = keyof typeof TABS;

/** The name that the last tab is saved under. */
const LAST_TAB_KEY = 'ff:mode';

const isTab = (text: string): text is Tab => Object.hasOwn(TABS, text);

const TAB_LIST: readonly Tab[] = Object.keys(TABS).filter(isTab);

/** The tab that the page was last on, or Grinding for a new visitor. */
const readLastTab = (storage: PageStorage): Tab => {
  const saved = storage.getItem(LAST_TAB_KEY);
  return TAB_LIST.find((tab) => TABS[tab].savedAs === saved) ?? 'grinding';
};

const saveLastTab = (storage: PageStorage, tab: Tab): void => storage.setItem(LAST_TAB_KEY, TABS[tab].savedAs);

export { TABS, TAB_LIST, isTab, readLastTab, saveLastTab };
export type { Tab };
