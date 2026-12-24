// What an item says in the game (public/data/tips/<language>/<n>.json, an item in chunk id % CHUNKS): its slot and type,
// damage, armor, stats, effects, set and flavour text, line by line as its tooltip shows them, in every language the page
// has. Worked out from the game client's tables (lib/tooltip.ts), which know every item. The tables are looked at once a
// day, and the texts rebuilt when one changed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Items, Tips } from '../shared/types.d.ts';
import { LANGS, LOCALES, parseCsv, type CsvRow } from './lib/sources.ts';
import { NUMBER_TABLES, Numbers, TEXT_TABLES, Tooltips, Words, type NumberTable, type TextTable } from './lib/tooltip.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';

/** Raise it when a change here or in lib/tooltip.ts gives other texts: they are then all made again. */
const TIPS_VERSION = 1;
const CHUNKS = 64, AT_ONCE = 3, DAY = 86400_000;
const log = logger('tips');
const items = readJson<Items>(path.join(OUT, 'loot/items.json'), {});
const wago = path.join(STATE, 'src/wago'), build = fs.readdirSync(wago).filter((d) => /^[\d.]+$/.test(d)).at(-1);
if (!build) throw new Error('no client tables: run npm run pipeline -- loot first');
const sparseOf = (lang: string): string => fs.readFileSync(path.join(wago, build, `ItemSparse${lang === 'en' ? '' : '.' + LOCALES[lang as keyof typeof LOCALES]}.csv`), 'utf8');

/** Tables of this build with its hotfixes, in one language. */
async function tables<T extends string>(names: readonly T[], locale = ''): Promise<Record<T, string>> {
  const out = {} as Record<T, string>, todo = [...names];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let t = todo.shift(); t; t = todo.shift()) {
      const res = await fetchRetry(`https://wago.tools/db2/${t}/csv?build=${build}${locale ? `&locale=${locale}` : ''}&useHotfixes`), body = await res.text();
      if (!res.ok || !/^\w+,/.test(body)) throw new Error(`${t} ${locale}: HTTP ${res.status}`);
      out[t] = body;
    }
  }));
  return out;
}
const rows = <T extends string>(t: Record<T, string>): Record<T, CsvRow[]> => Object.fromEntries(Object.entries<string>(t).map(([k, v]) => [k, parseCsv(v)])) as Record<T, CsvRow[]>;

/** A language's rows on top of the English ones: a table in another language lacks what a hotfix added, and may lack a text. */
function over(english: CsvRow[], local: CsvRow[], key: (r: CsvRow) => string): CsvRow[] {
  const by = new Map(local.map((r) => [key(r), r]));
  return english.map((e) => ({ ...e, ...Object.fromEntries(Object.entries(by.get(key(e)) ?? {}).filter(([k, v]) => v && k.endsWith('_lang'))) }));
}
const keyOf = (t: string) => (r: CsvRow): string => (t === 'ItemSubClass' ? `${r.ClassID}:${r.SubClassID}` : t === 'GlobalStrings' ? r.BaseTag! : r.ID!);

const doneFile = path.join(STATE, 'tips/done.json'), done = readJson<{ at?: number; items?: string; tables?: string }>(doneFile, {});
// The items' own rows; the other tables are only looked at once a day.
const own = crypto.createHash('sha1').update(build).update(`tips ${TIPS_VERSION}`);
for (const l of ['en', ...LANGS]) own.update(sparseOf(l));
const itemsKey = own.digest('hex');
if (done.items !== itemsKey || Date.now() - (done.at ?? 0) > DAY) {
  try {
    const numbers: Record<NumberTable, string> = await tables(NUMBER_TABLES), english: Record<TextTable, string> = await tables(TEXT_TABLES);
    const tablesKey = crypto.createHash('sha1').update(JSON.stringify([numbers, english])).digest('hex');
    if (done.items !== itemsKey || done.tables !== tablesKey) {
      const num = new Numbers(rows(numbers)), kind = new Map(parseCsv(fs.readFileSync(path.join(wago, build, 'Item.csv'), 'utf8')).map((r) => [r.ID, r]));
      const words = rows(english), sparse = parseCsv(sparseOf('en'));
      let count = 0;
      for (const lang of ['en', ...LANGS] as const) {
        const local = lang === 'en' ? null : rows(await tables(TEXT_TABLES, LOCALES[lang]));
        const tip = new Tooltips(num, new Words(lang, local ? (Object.fromEntries(TEXT_TABLES.map((t) => [t, over(words[t], local[t], keyOf(t))])) as typeof words) : words));
        const flavour = new Map(lang === 'en' ? [] : parseCsv(sparseOf(lang)).map((r) => [r.ID, r.Description_lang]));
        const chunks: Tips[] = Array.from({ length: CHUNKS }, () => ({}));
        for (const r of sparse) {
          const id = +r.ID!, k = kind.get(r.ID);
          if (!items[id] || !k) continue;
          const lines = tip.lines(r, +k.ClassID!, +k.SubclassID!, flavour.get(r.ID) || (r.Description_lang ?? ''));
          if (lines.length) { chunks[id % CHUNKS]![id] = lines; count++; }
        }
        chunks.forEach((c, n) => writeJson(path.join(OUT, 'tips', lang, `${n}.json`), c));
      }
      log(`${Math.round(count / (LANGS.length + 1))} item texts in ${LANGS.length + 1} languages, from the tables of ${build}`);
    }
    writeJson(doneFile, { at: Date.now(), items: itemsKey, tables: tablesKey });
  } catch (e) {
    log(`client tables unavailable (${e instanceof Error ? e.message : e}): the item texts stay as they are`);
  }
}
