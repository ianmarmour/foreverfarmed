import { describe, expect, it } from 'vitest';
import { BETA_KEY, findView, followAddress, readOldHash } from './links.ts';
import { SETTINGS_KEY, readSettings } from './providers/saved-settings.ts';
import { createMemoryStorage } from './providers/storage.ts';

const follow = (address: string, storage = createMemoryStorage()): string => followAddress(new URL(address, 'https://foreverfarmed.com'), storage);

describe('readOldHash', () => {
  it.each([
    ['#us-110', { houseKey: 'us-110', path: null }],
    ['#us-110-items', { houseKey: 'us-110', path: null }],
    ['#us-110-mob-1837', { houseKey: 'us-110', path: '/grinding/mob/1837' }],
    ['#eu-113-item-2589', { houseKey: 'eu-113', path: '/grinding/item/2589' }],
    ['#footer', null],
    ['', null],
  ])('reads %j', (hash, link) => expect(readOldHash(hash)).toEqual(link));
});

describe('findView', () => {
  it.each([
    ['/', '/mining'],
    ['/nothing', '/mining'],
    ['/dungeons/the-stockade', '/dungeons/the-stockade'],
    ['/herbing/item/8831', '/herbing/item/8831'],
    ['/mob/7441', '/grinding/mob/7441'],
    ['/item/12803', '/mining/item/12803'],
  ])('leads from %s to %s in beta mode', (pathname, view) => expect(findView(pathname, { isBeta: true, lastTab: 'mining' })).toBe(view));

  it.each([
    ['/', '/grinding'],
    ['/dungeons/the-stockade', '/grinding'],
    ['/herbing/item/8831', '/grinding/item/8831'],
    ['/item/12803', '/grinding/item/12803'],
    ['/grinding/mob/7441', '/grinding/mob/7441'],
  ])('leads from %s to %s for everyone else', (pathname, view) => expect(findView(pathname, { isBeta: false, lastTab: 'mining' })).toBe(view));
});

describe('followAddress', () => {
  it('saves the auction house of an old link and keeps the other settings', () => {
    const storage = createMemoryStorage();
    storage.setItem(SETTINGS_KEY, '{"h":"eu-110","d":700}');

    expect(follow('/#us-110-mob-1837', storage)).toBe('/grinding/mob/1837');
    expect(readSettings(storage.getItem(SETTINGS_KEY), 'en')).toMatchObject({ houseKey: 'us-110', damagePerSecond: 700 });
  });

  it('turns beta mode on and off', () => {
    const storage = createMemoryStorage();

    expect(follow('/herbing?beta=1', storage)).toBe('/herbing');
    expect(storage.getItem(BETA_KEY)).toBe('1');
    follow('/', storage);
    expect(storage.getItem(BETA_KEY)).toBe('1');
    follow('/?beta=0', storage);
    expect(storage.getItem(BETA_KEY)).toBeNull();
  });

  it('leaves other addresses alone', () => expect(follow('/grinding/mob/7441')).toBe('/grinding/mob/7441'));
});
