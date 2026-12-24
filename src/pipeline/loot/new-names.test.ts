import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { createFingerprint } from './fingerprint.ts';
import { findNewNames } from './new-names.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const context = useTestPipeline();
const TOKEN = 'https://oauth.battle.net/token';
const createAddress = (id: string, namespace: string): string => `https://us.api.blizzard.com/data/wow/${id}?namespace=${namespace}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
  context.pages.set(TOKEN, JSON.stringify({ access_token: 'secret' }));
  context.pages.set(createAddress('creature/5', 'static-forever-us'), JSON.stringify({ name: { en_US: 'Bear', de_DE: 'Bär' } }));
  const item = { name: { en_US: 'Axe' }, quality: { type: 'RARE' }, sell_price: 9, required_level: 60, preview_item: { binding: { type: 'ON_ACQUIRE' } }, item_class: { id: 2 }, item_subclass: { id: 0 } };
  context.pages.set(createAddress('item/7', 'static-classic1x-us'), JSON.stringify(item));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('findNewNames', () => {
  it('asks once for each unknown ID, and in Classic Era too', async () => {
    const names = await findNewNames({ mobIds: [5, 6], itemIds: [7] }, context);
    expect(names.mobs).toEqual(new Map([[5, { en: 'Bear', de: 'Bär' }]]));
    expect(names.items.get(7)).toEqual({ names: { en: 'Axe' }, quality: 3, vendorPrice: 9, bindsOnPickup: true, requiredLevel: 60, classId: 2, subclassId: 0 });
    expect(context.requests).toHaveLength(6);
    expect(await findNewNames({ mobIds: [5, 6], itemIds: [7] }, context)).toEqual(names);
    expect(context.requests).toHaveLength(6);
  });

  it('asks again after three days for what was not there', async () => {
    await findNewNames({ mobIds: [5, 6], itemIds: [] }, context);
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    context.pages.set(createAddress('creature/6', 'static-forever-us'), JSON.stringify({ name: { en_US: 'Wolf' } }));
    expect((await findNewNames({ mobIds: [5, 6], itemIds: [] }, context)).mobs.get(6)).toEqual({ en: 'Wolf' });
  });

  it('goes on without the API', async () => {
    context.pages.delete(TOKEN);
    expect((await findNewNames({ mobIds: [5], itemIds: [] }, context)).mobs.size).toBe(0);
    expect(context.messages[0]).toContain('The other new names wait for the next run');
  });
});

describe('createFingerprint', () => {
  it('changes with the files and with the version', () => {
    const folder = path.join(context.stateFolder, 'inputs');
    const file = path.join(folder, 'one.txt');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(file, 'a');
    const first = createFingerprint([folder, 'missing.txt'], 1);
    expect(first).toMatch(/^[\da-f]{16}$/);
    expect(createFingerprint([file], 1)).toBe(first);
    expect(createFingerprint([folder], 2)).not.toBe(first);
    fs.writeFileSync(file, 'b');
    expect(createFingerprint([folder], 1)).not.toBe(first);
  });
});
