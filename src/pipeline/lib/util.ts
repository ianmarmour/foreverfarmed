// Small helpers shared by the pipeline scripts.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const ROOT = path.resolve(import.meta.dirname, '../../..');
export const STATE = process.env.STATE_DIR ?? path.join(ROOT, 'state');
export const OUT = process.env.OUT_DIR ?? path.join(ROOT, 'public/data');

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function logger(tag: string): (...a: unknown[]) => void {
  return (...a) => console.log(`[${tag}]`, ...a);
}

export function readJson<T>(file: string, fallback: T): T {
  try {
    const buf = fs.readFileSync(file);
    return JSON.parse((file.endsWith('.gz') ? zlib.gunzipSync(buf) : buf).toString('utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Write JSON (gzipped when the name ends in .gz). Returns true when the file's contents changed. */
export function writeJson(file: string, value: unknown): boolean {
  const text = JSON.stringify(value);
  const body = file.endsWith('.gz') ? zlib.gzipSync(text) : Buffer.from(text);
  try {
    const old = fs.readFileSync(file);
    if (file.endsWith('.gz') ? zlib.gunzipSync(old).toString('utf8') === text : old.equals(body)) return false;
  } catch {
    // new file
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', body);
  fs.renameSync(file + '.tmp', file);
  return true;
}

export const round = (v: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/** Plain HTTP GET with retries. Throws after the last attempt. */
export async function fetchRetry(url: string, init: RequestInit = {}, tries = 3): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.ok || res.status === 304 || res.status === 404 || attempt >= tries) return res;
      if (res.status !== 429 && res.status < 500) return res;
    } catch (e) {
      if (attempt >= tries) throw e;
    }
    await sleep(1500 * attempt);
  }
}

export function groupBy<T, K>(list: Iterable<T>, key: (v: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const v of list) {
    const k = key(v);
    const arr = m.get(k);
    if (arr) arr.push(v);
    else m.set(k, [v]);
  }
  return m;
}

/** How surprising d drops in n corpses are at rate q: n·KL(d/n ‖ q), a Chernoff bound on -ln P. */
export function surprise(d: number, n: number, q: number): number {
  if (n <= 0) return 0;
  const f = d / n;
  q = Math.min(Math.max(q, 1e-9), 1 - 1e-9);
  const t = (a: number, b: number): number => (a > 0 ? a * Math.log(a / b) : 0);
  return n * (t(f, q) + t(1 - f, 1 - q));
}
