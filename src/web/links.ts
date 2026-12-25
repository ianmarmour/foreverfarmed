// What an address means when the page starts: links from before every view had an address of its own, tabs that aren't open to
// everyone yet, and the switch for beta mode.
import { SETTINGS_KEY, readSettings, writeSettings } from './providers/saved-settings.ts';
import type { PageStorage } from './providers/storage.ts';
import { type Tab, isTab, readLastTab } from './tabs.ts';

/** What the hash of an old link names. */
interface OldLink {
  readonly houseKey: string;
  /** The address of the mob or item that it opens, or null when it only names an auction house. */
  readonly path: string | null;
}

/** What decides which tab an address leads to. */
interface TabAccess {
  /** Whether the tabs that are still in the works are open. */
  readonly isBeta: boolean;
  readonly lastTab: Tab;
}

/** Set while early features are on. */
const BETA_KEY = 'ff:beta';
const OLD_HASH = /^#(?<houseKey>[a-z]+-\d+)(?:-(?:items|(?<kind>mob|item)-(?<id>\d+)))?$/;

/** Reads a hash such as `#us-110`, `#us-110-mob-1837`, or `#us-110-item-2589`. */
const readOldHash = (hash: string): OldLink | null => {
  const { houseKey, kind, id } = OLD_HASH.exec(hash)?.groups ?? {};
  if (!houseKey) return null;
  return { houseKey, path: kind && id ? `/grinding/${kind}/${id}` : null };
};

const saveHouse = (storage: PageStorage, houseKey: string): void => {
  const settings = readSettings(storage.getItem(SETTINGS_KEY), navigator.language);
  storage.setItem(SETTINGS_KEY, writeSettings({ ...settings, houseKey }));
};

/** `?beta=1` turns early features on for this browser, and `?beta=0` turns them off. */
const switchBeta = (storage: PageStorage, choice: string | null): void => {
  if (choice === '1') storage.setItem(BETA_KEY, '1');
  if (choice === '0') storage.removeItem(BETA_KEY);
};

const readBeta = (storage: PageStorage): boolean => storage.getItem(BETA_KEY) !== null;

/** The address of the view that an address leads to. Only Grinding is open to everyone. */
const findView = (pathname: string, { isBeta, lastTab }: TabAccess): string => {
  const [tab = '', kind = '', id = ''] = pathname.split('/').filter(Boolean);
  const home = isBeta ? lastTab : 'grinding';
  // Mobs and items had addresses of their own before each tab did.
  if (tab === 'mob' && kind) return `/grinding/mob/${kind}`;
  if (tab === 'item' && kind) return `/${home}/item/${kind}`;
  if (!isTab(tab)) return `/${home}`;
  if (isBeta || tab === 'grinding') return pathname;
  return kind === 'mob' || kind === 'item' ? `/grinding/${kind}/${id}` : '/grinding';
};

/** Does what an address asks for, and returns the address that says only what the page shows. */
const followAddress = ({ pathname, searchParams, hash }: URL, storage: PageStorage): string => {
  switchBeta(storage, searchParams.get('beta'));
  const link = readOldHash(hash);
  if (link) saveHouse(storage, link.houseKey);
  return link?.path ?? findView(pathname, { isBeta: readBeta(storage), lastTab: readLastTab(storage) });
};

export { BETA_KEY, findView, followAddress, readBeta, readOldHash };
