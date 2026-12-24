// What an item says in the game (public/data/tips/<language>/<n>.json, an item in chunk id % CHUNKS): its slot and type,
// damage, armor, stats, effects, set and flavour text, line by line as its tooltip shows them, in every language the page
// has. From the Blizzard API's item data. There are some 26,000 items, so each run asks for a share: first what drops
// that Forever added (the new dungeons' gear), then everything else that drops, then the rest. When every item has been
// asked for, a share is asked again each day, oldest first, for hotfixes.
import path from 'node:path';
import type { Items, Tips } from '../shared/types.d.ts';
import { api, token } from './lib/blizzard.ts';
import { OUT, STATE, logger, readJson, writeJson } from './lib/util.ts';

const CHUNKS = 64, A_RUN = 3000, AGAIN = 1000, AT_ONCE = 12;
const LANGS: Record<string, string> = { en: 'en_US', de: 'de_DE', es: 'es_ES', fr: 'fr_FR', pt: 'pt_BR', ru: 'ru_RU', ko: 'ko_KR', zh: 'zh_CN', tw: 'zh_TW' };
const log = logger('tips');

/** A text in every language, a number, or absent, as the API gives them when no locale is asked for. */
type Text = string | Record<string, string>;
interface Shown { display_string?: Text; display?: { display_string?: Text } }
interface Preview {
  binding?: { name?: Text };
  unique_equipped?: Text;
  inventory_type?: { type?: string; name?: Text };
  item_subclass?: { name?: Text };
  is_subclass_hidden?: boolean;
  container_slots?: Shown;
  weapon?: { damage?: Shown; attack_speed?: Shown; dps?: Shown };
  armor?: Shown;
  shield_block?: Shown;
  stats?: (Shown & { is_equip_bonus?: boolean })[];
  durability?: Shown;
  requirements?: { level?: Shown; skill?: Shown; reputation?: Shown; ability?: Shown; playable_classes?: Shown; playable_races?: Shown };
  spells?: { description?: Text }[];
  set?: Shown & { effects?: Shown[] };
  description?: Text;
}

/** The tooltip's lines in one language: [colour, left, right]. Colours: 0 white, 1 green (effects), 2 gold (flavour), 3 grey. */
export function tipLines(p: Preview, loc: string): Tips[string] {
  const say = (t: Text | undefined): string => ((typeof t === 'string' ? t : (t?.[loc] ?? t?.en_US)) ?? '').replace(/\|c[0-9a-f]{8}|\|r/gi, '').trim();
  const show = (s: Shown | undefined): string => say(s?.display_string ?? s?.display?.display_string);
  const out: Tips[string] = [];
  const line = (colour: 0 | 1 | 2 | 3, left: string, right = ''): void => { if (left || right) out.push(right ? [colour, left, right] : [colour, left]); };
  line(0, say(p.binding?.name));
  line(0, say(p.unique_equipped));
  const slot = p.inventory_type?.type === 'NON_EQUIP' ? '' : say(p.inventory_type?.name);
  if (slot) line(0, slot, p.is_subclass_hidden ? '' : say(p.item_subclass?.name));
  line(0, show(p.container_slots));
  line(0, show(p.weapon?.damage), show(p.weapon?.attack_speed));
  line(0, show(p.weapon?.dps));
  line(0, show(p.armor));
  line(0, show(p.shield_block));
  for (const s of p.stats ?? []) line(s.is_equip_bonus ? 1 : 0, show(s));
  line(0, show(p.durability));
  const need = p.requirements;
  for (const s of [need?.playable_classes, need?.playable_races, need?.level, need?.skill, need?.ability, need?.reputation]) line(0, show(s));
  for (const s of p.spells ?? []) line(1, say(s.description));
  if (p.set) { line(2, show(p.set)); for (const e of p.set.effects ?? []) line(3, show(e)); }
  const flavour = say(p.description);
  if (flavour) line(2, `"${flavour}"`);
  return out;
}

const items = readJson<Items>(path.join(OUT, 'loot/items.json'), {});
const askedFile = path.join(STATE, 'tips', 'asked.json'); // item -> the day it was asked for
const asked = readJson<Record<string, number>>(askedFile, {});
const today = Math.floor(Date.now() / 86400_000);
const rank = (id: string): number => { const it = items[id]!, drops = Array.isArray(it[5]) && it[5].length > 0; return drops ? (it[6] & 4 ? 0 : 1) : 2; };
let todo = Object.keys(items).filter((id) => !(id in asked)).sort((a, b) => rank(a) - rank(b) || +b - +a).slice(0, A_RUN);
if (!todo.length && !Object.values(asked).includes(today)) todo = Object.keys(items).sort((a, b) => asked[a]! - asked[b]!).slice(0, AGAIN);
if (todo.length) {
  try {
    const tok = await token(), got = new Map<string, Preview | null>();
    let next = 0, failed = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < todo.length && failed < 20) {
        const id = todo[next++]!;
        try {
          const r = await api<{ preview_item?: Preview }>(tok, 'us', `/data/wow/item/${id}?namespace=static-forever-us`, 2, null);
          got.set(id, r?.body.preview_item ?? null);
        } catch { failed++; }
      }
    }));
    for (const [lang, loc] of Object.entries(LANGS)) {
      const byChunk = new Map<number, [string, Preview | null][]>();
      for (const e of got) (byChunk.get(+e[0] % CHUNKS) ?? byChunk.set(+e[0] % CHUNKS, []).get(+e[0] % CHUNKS)!).push(e);
      for (const [n, list] of byChunk) {
        const file = path.join(OUT, 'tips', lang, `${n}.json`), chunk = readJson<Tips>(file, {});
        for (const [id, p] of list) { const lines = p ? tipLines(p, loc) : []; if (lines.length) chunk[id] = lines; }
        writeJson(file, chunk);
      }
    }
    for (const id of got.keys()) asked[id] = today;
    writeJson(askedFile, asked);
    const left = Object.keys(items).filter((id) => !(id in asked)).length;
    log(`${got.size} items asked for, ${[...got.values()].filter(Boolean).length} known to Blizzard${failed ? `, ${failed} failed` : ''}; ${left} left`);
  } catch (e) {
    log(`Blizzard API unavailable (${e instanceof Error ? e.message : e}): item texts wait for the next run`);
  }
}
