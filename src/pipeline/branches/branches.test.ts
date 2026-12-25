import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { runGit } from './git.ts';
import { pullBranch } from './pull.ts';
import { pushBranch } from './push.ts';
import { type BranchPlace, type SavedBranch, SAVED_BRANCHES } from './saved-branches.ts';

const pipeline = useTestPipeline();
const parent = path.dirname(pipeline.stateFolder);
const origin = path.join(parent, 'origin.git');
const branch: SavedBranch = { name: 'cache', contents: ['state/src', 'public/icons.json', 'public/maps'], omitted: ['state/src/att'] };

/** A clone of the repository with some files in it. */
const createPlace = (name: string, files: Readonly<Record<string, string>> = {}): BranchPlace => {
  const root = path.join(parent, name);
  runGit(parent, 'clone', '--quiet', origin, root);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return { root, log: pipeline.log };
};

const listFiles = ({ root }: BranchPlace): readonly string[] =>
  fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter((file) => !file.startsWith('.'))
    .toSorted();

const findCommit = (): string => runGit(origin, 'rev-parse', 'cache');

const FILES = { 'state/src/items.csv': 'ID', 'state/src/att/mobs.lua': '{}', 'public/icons.json': '[]', 'public/index.html': '<p>' };

beforeEach(() => runGit(parent, 'init', '--quiet', '--bare', origin));

describe('pushBranch and pullBranch', () => {
  it('bring the files of one run to the next, without what the branch leaves out', () => {
    pushBranch(branch, createPlace('first', FILES));
    const next = createPlace('next');
    pullBranch(branch, next);
    expect(listFiles(next)).toEqual(['public/icons.json', 'state/src/items.csv']);
    expect(pipeline.messages).toEqual(['pushed cache', 'pulled cache']);
  });

  it('keep a single commit', () => {
    const place = createPlace('first', FILES);
    pushBranch(branch, place);
    fs.writeFileSync(path.join(place.root, 'public/icons.json'), '[1]');
    pushBranch(branch, place);
    expect(runGit(origin, 'log', '--format=%an', 'cache')).toBe('Forever Farmed');
    expect(runGit(origin, 'show', 'cache:public/icons.json')).toBe('[1]');
  });

  it('push nothing when nothing changed', () => {
    pushBranch(branch, createPlace('first', FILES));
    const commit = findCommit();
    const next = createPlace('next');
    pullBranch(branch, next);
    pushBranch(branch, next);
    expect(pipeline.messages.at(-1)).toBe('cache is unchanged');
    expect(findCommit()).toBe(commit);
  });
});

describe('pushBranch', () => {
  it('keeps a commit that is newer than the one that the run started from', () => {
    const first = createPlace('first', FILES);
    pushBranch(branch, first);
    const second = createPlace('second');
    pullBranch(branch, second);
    fs.writeFileSync(path.join(first.root, 'public/icons.json'), '[1]');
    pushBranch(branch, first);
    fs.writeFileSync(path.join(second.root, 'public/icons.json'), '[2]');
    pushBranch(branch, second);
    expect(pipeline.messages.at(-1)).toBe('the cache branch has a newer commit, which stays');
    expect(runGit(origin, 'show', 'cache:public/icons.json')).toBe('[1]');
  });

  it('fails when the repository is gone', () => {
    const place = createPlace('first', FILES);
    fs.rmSync(origin, { recursive: true });
    expect(() => pushBranch(branch, place)).toThrow("The cache branch can't be pushed");
  });
});

describe('pullBranch', () => {
  it('starts without files when there is no branch yet', () => {
    const place = createPlace('first');
    pullBranch(branch, place);
    expect(listFiles(place)).toEqual([]);
    expect(pipeline.messages).toEqual(['there is no cache branch yet, so this run starts without one']);
  });

  it('fails when the repository is gone, so that a run never goes on without its files', () => {
    const place = createPlace('first');
    fs.rmSync(origin, { recursive: true });
    expect(() => pullBranch(branch, place)).toThrow('git ls-remote');
  });
});

describe('SAVED_BRANCHES', () => {
  it('leave out of the state what the cache holds', () => {
    const [state, cache] = SAVED_BRANCHES;
    const cached = cache?.contents.filter((entry) => entry.startsWith('state/'));
    expect(state?.omitted).toEqual([...(cached ?? []), 'state/client']);
  });
});
