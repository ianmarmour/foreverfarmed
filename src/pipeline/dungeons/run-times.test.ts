import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { readData } from '../files.ts';
import { useTestPipeline } from '../testing/server.ts';
import { parseRunTime, updateRunTimes } from './run-times.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const PAGE = 'https://metabot.gg/en/wow-forever/dungeons';
const context = useTestPipeline();

const createPage = (range: string, runs: string): string =>
  `<style>p{}</style><h2>Median full clear</h2><p>Half of runs take <b>${range}</b> min</p><p>Run times use the ${runs} runs</p>`;

describe('parseRunTime', () => {
  it('reads the quicker quarter and the number of runs', () => {
    expect(parseRunTime(createPage('24 – 36', '1,204'))).toEqual({ minutes: 24, runs: 1204 });
  });

  it.each([
    ['too few runs', createPage('24 – 36', '12')],
    ['a time that no group could have', createPage('2 – 4', '500')],
    ['no times', '<p>Not found</p>'],
  ])('ignores a page with %s', (_, page) => {
    expect(parseRunTime(page)).toBeNull();
  });
});

describe('updateRunTimes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the pages once a week', async () => {
    context.pages.set(`${PAGE}/deadmines`, createPage('31 – 40', '244'));
    vi.stubGlobal('fetch', createServer(404));
    const dungeons = new Set(['The Deadmines', 'Uldaman', 'Dire Maul East']);
    const expected = [{ minutes: 31, runs: 244, dungeons: ['The Deadmines'] }, { minutes: 31, runs: 2, dungeons: ['Dire Maul East'] }];
    expect(await updateRunTimes(dungeons, context)).toEqual(expected);
    context.requests.length = 0;
    expect(await updateRunTimes(dungeons, context)).toEqual(expected);
    expect(context.requests).toEqual([]);
    expect(readData(path.join(context.stateFolder, 'dungeons/times.json'), z.unknown())).toEqual({ at: Date.now(), times: { 'The Deadmines': [31, 244] } });
  });

  it('keeps the last times when the server refuses', async () => {
    context.pages.set(`${PAGE}/ragefire-chasm`, createPage('20 – 40', '50'));
    vi.stubGlobal('fetch', createServer(404));
    await updateRunTimes(new Set(), context);
    vi.setSystemTime(new Date('2027-01-02T12:00:00Z'));
    context.requests.length = 0;
    vi.stubGlobal('fetch', createServer(403));
    context.pages.clear();
    expect(await updateRunTimes(new Set(['Ragefire Chasm']), context)).toEqual([{ minutes: 20, runs: 50, dungeons: ['Ragefire Chasm'] }]);
    expect(context.requests).toHaveLength(1);
  });

  /** A server that answers with this status for a page that it doesn't have. */
  const createServer = (missing: number) => (input: string): Promise<Response> => {
    context.requests.push(input);
    const body = context.pages.get(input);
    return Promise.resolve(body === undefined ? new Response('', { status: missing }) : new Response(body));
  };
});
