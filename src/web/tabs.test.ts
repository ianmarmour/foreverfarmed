import { expect, it } from 'vitest';
import { createMemoryStorage } from './providers/storage.ts';
import { TAB_LIST, isTab, readLastTab, saveLastTab } from './tabs.ts';

it('knows the tabs in their order', () => {
  expect(TAB_LIST).toEqual(['grinding', 'dungeons', 'herbing', 'mining']);
  expect(['dungeons', 'fishing', 'toString', ''].map(isTab)).toEqual([true, false, false, false]);
});

it('remembers the last tab under the name that it always had', () => {
  const storage = createMemoryStorage();

  expect(readLastTab(storage)).toBe('grinding');
  saveLastTab(storage, 'herbing');
  expect(storage.getItem('ff:mode')).toBe('herb');
  expect(readLastTab(storage)).toBe('herbing');
});
