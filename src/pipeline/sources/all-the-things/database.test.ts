import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestPipeline } from '../../testing/server.ts';
import { readAllTheThings } from './database.ts';

const context = useTestPipeline();
const getServer = (): string => path.join(context.stateFolder, '../server');
const runGit = (...words: readonly string[]): string =>
  execFileSync('git', ['-C', getServer(), '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...words], { encoding: 'utf8' }).trim();

/** Puts files into the repository and commits them. */
const publish = (files: Readonly<Record<string, string>>): void => {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(getServer(), '.contrib/.db', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  runGit('add', '-A');
  runGit('commit', '-qm', 'Change');
};

beforeEach(() => {
  fs.mkdirSync(getServer(), { recursive: true });
  execFileSync('git', ['init', '-q', getServer()]);
  // Git reads the repository from the folder, not from the internet.
  vi.stubEnv('GIT_CONFIG_COUNT', '1');
  vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${getServer()}.insteadOf`);
  vi.stubEnv('GIT_CONFIG_VALUE_0', 'https://github.com/ATTWoWAddon/AllTheThings.git');
  publish({
    'shared/maps.lua': '\uFEFFMAP.SILITHUS = 1451;\n-- #if TBC\nMAP.SILITHUS = 81;\n-- #endif',
    'forever/.config/forever.config': '{ "DataPhase": "Forever", "DataPatch": [1, 60, 1], "PreProcessorTags": ["ANYCLASSIC", ], }',
    'forever/zones/silithus.lua': 'm(MAP.SILITHUS, { \n\tn(100, {\t-- Dredge\n\t\ti(17), i(18) }),\n})',
    'forever/zones/more.lua': 'n(100, { coord = { 1, 2, MAP.SILITHUS }, groups = { i(17) } }), o(200, { i(17) }), n(101, { i(17) })\nobjective(1, {\t-- 0/1 Dredge slain\n\tprovider = { "n", 100 },\n})',
    'forever/.nyi/items.lua': 'i(18), i(19)',
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('readAllTheThings', () => {
  it('puts the files together', async () => {
    const findings = await readAllTheThings(context);
    expect(findings.creatures.get(100)).toEqual({ name: 'Dredge', maps: new Map([[1451, 1]]), instance: null });
    expect([...findings.creatureDrops]).toEqual([[17, [100, 101]], [18, [100]]]);
    expect([...findings.objectDrops]).toEqual([[17, [200]]]);
    expect(findings).toMatchObject({ neverMade: new Set([19]), singleTargets: new Set([100]), fileCount: 3, commit: runGit('rev-parse', 'HEAD') });
  });

  it('reads the files again only when they changed', async () => {
    await readAllTheThings(context);
    await readAllTheThings(context);
    expect(context.messages).toHaveLength(1);
    publish({ 'forever/zones/more.lua': 'n(102, { i(17) })' });
    expect((await readAllTheThings(context)).creatureDrops.get(17)).toEqual([102, 100]);
    expect(context.messages).toHaveLength(2);
  });

  it('reads the files again when an older version of the site saved what they say', async () => {
    const findings = await readAllTheThings(context);
    fs.writeFileSync(path.join(context.stateFolder, 'src/att.json'), JSON.stringify({ npc: {}, commit: findings.commit, v: 2 }));
    expect(await readAllTheThings(context)).toEqual(findings);
    expect(context.messages).toHaveLength(2);
  });

  it('keeps the last files when the server is away', async () => {
    const findings = await readAllTheThings(context);
    fs.rmSync(getServer(), { recursive: true });
    expect(await readAllTheThings(context)).toEqual(findings);
    expect(context.messages.at(-1)).toContain('AllTheThings stays as it was');
  });

  it('reports a first run without a server', async () => {
    fs.rmSync(getServer(), { recursive: true });
    await expect(readAllTheThings(context)).rejects.toThrow('There is no copy of AllTheThings yet');
  });
});
