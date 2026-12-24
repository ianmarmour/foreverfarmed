// Cuts real data down to a few farms for the integration tests: node tools/make-fixture.ts [data folder]
import fs from 'node:fs';
import path from 'node:path';
import type {
  DungeonPool, DungeonPools, DungeonRuns, DungeonsFile, FightsFile, HouseFile, Icons, Items, Meta, MobRow, Names, NodesFile, PoolChunk, RoutesIndex, Tips, Version,
} from '../src/shared/types.d.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const FROM = path.resolve(process.argv[2] ?? path.join(ROOT, 'public/data'));
const TO = path.join(ROOT, 'tst/fixture');
const HOUSES = ['eu-110', 'us-110'];
const ZONES = ['4', '46'];
/** The zone whose route the tests open, by the folder of its loops. */
const OPENED = { routes: '4', 'routes/ore': '46' };
const DUNGEONS = ['The Stockade', 'Ragefire Chasm'];
const FARMS_PER_RANK = 12;
const DROPS_PER_POOL = 16;

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(FROM, file), 'utf8'));
const write = (file: string, value: unknown): void => {
  const target = path.join(TO, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(value)}\n`);
};
const copy = (file: string): void => write(file, read(file));

const pickEntries = <Value>(record: Record<string, Value>, keep: (key: string) => boolean): Record<string, Value> =>
  Object.fromEntries(Object.entries(record).filter(([key]) => keep(key)));

const meta: Meta = read('meta.json');
const version: Version = read('loot/version.json');
const mobs: MobRow[] = read('loot/mobs.json');
const items: Items = read('loot/items.json');
const dungeons: DungeonsFile = pickEntries(read('dungeons.json'), (name) => DUNGEONS.includes(name));
const houses = new Map<string, HouseFile>(HOUSES.map((key) => [key, read(`h/${key}.json`)]));

const pickMobs = (): Set<number> => {
  const values = new Map(houses.get('eu-110')?.mobs.map((value) => [value[0], value[1]]));
  const best = mobs.toSorted((first, second) => (values.get(second[0]) ?? 0) - (values.get(first[0]) ?? 0));
  const open = [0, 1, 4].flatMap((rank) => best.filter((mob) => mob[4] === rank && mob[6] === 'w').slice(0, FARMS_PER_RANK));
  const inside = Object.values(dungeons).flatMap((dungeon) => dungeon.mobs.map(([id]) => id));
  return new Set([...open.map((mob) => mob[0]), ...inside]);
};
const chosen = pickMobs();

const cutPools = (): PoolChunk[] =>
  Array.from({ length: version.pools }, (_, chunk) => {
    const pools: PoolChunk = pickEntries(read(`loot/pool/${chunk}.json`), (id) => chosen.has(Number(id)));
    for (const pool of Object.values(pools)) {
      pool.l = pool.l.slice(0, DROPS_PER_POOL);
      pool.s = pool.s.slice(0, DROPS_PER_POOL);
    }
    return pools;
  });
const pools = cutPools();

const cutDungeonPool = (pool: DungeonPool): DungeonPool => pool.slice(0, DROPS_PER_POOL);
const allDungeonPools: DungeonPools = read('dungeon-pools.json');
const dungeonPools: DungeonPools = Object.fromEntries(DUNGEONS.flatMap((name) => {
  const pool = allDungeonPools[name];
  if (!pool) return [];
  const { boss, trash, skins } = pool;
  return [[name, { boss: cutDungeonPool(boss), trash: cutDungeonPool(trash), skins: { boss: cutDungeonPool(skins.boss), trash: cutDungeonPool(skins.trash) } }]];
}));

const allNodes: NodesFile = read('nodes.json');
const nodes: NodesFile = { types: allNodes.types, zones: pickEntries(allNodes.zones, (zone) => ZONES.includes(zone)) };

const usedItems = new Set<number>([
  ...pools.flatMap((chunk) => Object.values(chunk).flatMap((pool) => [...pool.l, ...pool.s].map(([item]) => item))),
  ...mobs.filter((mob) => chosen.has(mob[0])).flatMap((mob) => mob[11].map(([item]) => item)),
  ...Object.values(dungeonPools).flatMap((pool) => [...pool.boss, ...pool.trash].map(([item]) => item)),
  ...Object.values(dungeons).flatMap((dungeon) => dungeon.boxes.flatMap((box) => box[4].map(([item]) => item))),
  ...Object.values(allNodes.types).flatMap((node) => node[3].map(([item]) => item)),
  ...[...houses.values()].flatMap((house) => house.mobs.filter(([id]) => chosen.has(id)).flatMap((value) => [...value[3], ...(value[6] ?? [])].map(([item]) => item))),
]);
const isUsed = (id: string): boolean => usedItems.has(Number(id));

const cutItems = (): Items => {
  const cut: Items = pickEntries(items, isUsed);
  for (const item of Object.values(cut)) {
    if (Array.isArray(item[5])) item[5] = item[5].filter((source) => (source[0] !== 'm' && source[0] !== 's') || chosen.has(source[4]));
  }
  return cut;
};

const cutHouse = (house: HouseFile): HouseFile => ({
  ...house,
  rows: house.rows.filter(([item]) => usedItems.has(item)),
  mobs: house.mobs.filter(([id]) => chosen.has(id)),
  ...(house.spikes ? { spikes: pickEntries(house.spikes, (id) => chosen.has(Number(id))) } : {}),
  ...(house.thin ? { thin: pickEntries(house.thin, (id) => chosen.has(Number(id))) } : {}),
});

const cutFights = (): FightsFile => {
  const fights: FightsFile = read('fights.json');
  const pulls = pickEntries(fights.pulls, (id) => chosen.has(Number(id)));
  const present = new Set(Object.values(pulls).flatMap(([, groups]) => groups.flatMap(([, others]) => others.map(([id]) => id))));
  return { pulls, mobs: pickEntries(fights.mobs, (id) => present.has(Number(id)) || chosen.has(Number(id))) };
};

const cutRoutes = (folder: 'routes' | 'routes/ore'): void => {
  const index: RoutesIndex = read(`${folder}/index.json`);
  write(`${folder}/index.json`, { ...index, zones: pickEntries(index.zones, (zone) => ZONES.includes(zone)) });
  copy(`${folder}/${OPENED[folder]}.json`);
};

const cutNames = (language: string): void => {
  const names: Names = read(`loot/names/${language}.json`);
  write(`loot/names/${language}.json`, { i: pickEntries(names.i, isUsed), n: pickEntries(names.n, (id) => chosen.has(Number(id))) });
};

const cutTips = (language: string): void => {
  for (const chunk of Array.from({ length: 64 }, (_, index) => index)) {
    const tips: Tips = read(`tips/${language}/${chunk}.json`);
    write(`tips/${language}/${chunk}.json`, pickEntries(tips, isUsed));
  }
};

const cutIcons = (kept: Items): Icons => {
  const icons: Icons = read('icons.json');
  const keys = new Set(Object.values(kept).map((item) => item[3]));
  return { ...icons, at: pickEntries(icons.at, (key) => keys.has(key)) };
};

const cutDungeons = (): void => {
  const runs: DungeonRuns = pickEntries(read('dungeon-runs.json'), (name) => DUNGEONS.includes(name));
  write('dungeons.json', dungeons);
  write('dungeon-runs.json', runs);
  write('dungeon-pools.json', dungeonPools);
  copy('dungeon-times.json');
  copy('reals.json');
  for (const run of Object.values(runs)) if (run.map) copy(`dungeon-maps/${run.map}.json`);
  copy('dungeon-maps/the-stockade.floors.json');
};

fs.rmSync(TO, { recursive: true, force: true });
const cut = cutItems();
write('meta.json', { ...meta, houses: meta.houses.filter((house) => HOUSES.includes(house.key)) });
write('loot/version.json', version);
copy('loot/categories.json');
write('loot/mobs.json', mobs.filter((mob) => chosen.has(mob[0])));
write('loot/items.json', cut);
for (const [chunk, pool] of pools.entries()) if (Object.keys(pool).length > 0) write(`loot/pool/${chunk}.json`, pool);
for (const [key, house] of houses) write(`h/${key}.json`, cutHouse(house));
write('icons.json', cutIcons(cut));
write('fights.json', cutFights());
write('nodes.json', nodes);
copy('maps.json');
cutRoutes('routes');
cutRoutes('routes/ore');
cutNames('de');
cutTips('en');
cutDungeons();
console.log(`${chosen.size} mobs and ${Object.keys(cut).length} items in ${TO}`);
