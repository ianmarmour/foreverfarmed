// Keeps what the pipeline needs between runs in two branches of this repository, so each hourly run can start
// from a fresh clone:
//   state  (pushed every run)       auction snapshots and 48h history, API lookups
//   cache  (pushed when it changed) downloaded upstream tables, icons, and the built loot tables
// The state branch also holds the latest auction house files (public/data/h, meta.json), so the whole site can be
// rebuilt from the branches without asking Blizzard. Each run pushes only the branches whose files it changed.
// Each branch holds one commit, replaced on push.
//   node src/pipeline/state.ts pull    copy every branch into place (missing branches are skipped)
//   node src/pipeline/state.ts push    commit and force-push whichever changed
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, logger } from './lib/util.ts';

const log = logger('state');
const WORK = path.join(ROOT, '.branches');
interface Branch { name: string; paths: string[]; skip: (rel: string) => boolean }
const BRANCHES: Branch[] = [
  { name: 'state', paths: ['state', 'public/data/h', 'public/data/meta.json'], skip: (rel) => rel.startsWith('state/src') || rel.startsWith('state/icons') || rel.startsWith('state/maps') || rel.startsWith('state/terrain') || rel.startsWith('state/tips') || rel.startsWith('state/dungeons') },
  { name: 'cache', paths: ['state/src', 'state/icons', 'state/maps', 'public/data/loot', 'public/data/icons', 'public/data/icons.json', 'state/tips', 'public/data/tips', 'public/data/maps', 'public/data/maps.json', 'state/terrain', 'public/data/paths', 'public/data/minimap', 'public/data/routes', 'state/dungeons', 'public/data/dungeon-maps'], skip: (rel) => rel.startsWith('state/src/att/') || rel === 'state/src/att' || rel.startsWith('state/maps/raw') || rel.startsWith('state/terrain/raw') || rel.startsWith('state/dungeons/raw') },
];
const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const origin = (): string => git(ROOT, 'remote', 'get-url', 'origin');

function copy(from: string, to: string, rel: string, skip: (rel: string) => boolean): void {
  if (skip(rel) || !fs.existsSync(from)) return;
  if (fs.statSync(from).isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) copy(path.join(from, f), path.join(to, f), `${rel}/${f}`, skip);
  } else {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

function pull(): void {
  fs.mkdirSync(WORK, { recursive: true });
  for (const b of BRANCHES) {
    const dir = path.join(WORK, b.name);
    fs.rmSync(dir, { recursive: true, force: true });
    try {
      git(ROOT, 'clone', '-q', '--depth', '1', '--single-branch', '--branch', b.name, origin(), dir);
    } catch {
      log(`no ${b.name} branch yet: starting empty`);
      continue;
    }
    for (const p of b.paths) copy(path.join(dir, p), path.join(ROOT, p), p, () => false);
    fs.writeFileSync(path.join(WORK, `${b.name}.tree`), git(dir, 'rev-parse', 'HEAD^{tree}'));
    fs.writeFileSync(path.join(WORK, `${b.name}.commit`), git(dir, 'rev-parse', 'HEAD'));
    fs.rmSync(dir, { recursive: true, force: true });
    log(`pulled ${b.name}`);
  }
}

function push(): void {
  fs.mkdirSync(WORK, { recursive: true });
  for (const b of BRANCHES) {
    const dir = path.join(WORK, `${b.name}-out`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const p of b.paths) copy(path.join(ROOT, p), path.join(dir, p), p, b.skip);
    git(dir, 'init', '-q', '-b', b.name);
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=Forever Farmed', '-c', 'user.email=foreverfarmed@users.noreply.github.com', 'commit', '-q', '--allow-empty', '-m', `${b.name} ${new Date().toISOString()}`);
    const tree = git(dir, 'rev-parse', 'HEAD^{tree}');
    const known = (what: string): string => { const f = path.join(WORK, `${b.name}.${what}`); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : ''; };
    const before = known('tree');
    if (tree === before) log(`${b.name} unchanged`);
    else {
      // Only over the commit this run started from: a newer one (a first pass worked out elsewhere) stays.
      try {
        git(dir, 'push', '-q', `--force-with-lease=refs/heads/${b.name}:${known('commit')}`, origin(), `HEAD:refs/heads/${b.name}`);
        fs.writeFileSync(path.join(WORK, `${b.name}.tree`), tree);
        fs.writeFileSync(path.join(WORK, `${b.name}.commit`), git(dir, 'rev-parse', 'HEAD'));
        log(`pushed ${b.name}`);
      } catch (e) {
        if (!/stale info|rejected/.test(String((e as { stderr?: unknown }).stderr ?? e))) throw e;
        log(`${b.name} was changed meanwhile: kept the newer one`);
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const cmd = process.argv[2];
if (cmd === 'pull') pull();
else if (cmd === 'push') push();
else throw new Error('usage: node src/pipeline/state.ts pull|push');
