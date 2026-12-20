// Battle.net API access. Credentials: BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET, or none when a proxy adds them
// (the Claude environment this runs in injects the saved key into requests to oauth.battle.net).
import { sleep } from './util.ts';

export async function token(): Promise<string> {
  const id = process.env.BLIZZARD_CLIENT_ID, secret = process.env.BLIZZARD_CLIENT_SECRET;
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (id && secret) headers.Authorization = 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64');
  const res = await fetch('https://oauth.battle.net/token', { method: 'POST', headers, body: 'grant_type=client_credentials' });
  if (!res.ok) throw new Error(`Battle.net token: HTTP ${res.status}`);
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new Error('Battle.net token: no access_token in the answer');
  return body.access_token;
}

export interface ApiResult<T> {
  body: T;
  modified: number;
}

/**
 * GET a Blizzard API path. Returns null on 404. Adds the Forever dynamic namespace unless the path names one.
 * locale null: names come back in every language.
 */
export async function api<T>(tok: string, region: string, p: string, tries = 3, locale: string | null = 'en_US'): Promise<ApiResult<T> | null> {
  const ns = p.includes('namespace=') ? '' : `namespace=dynamic-forever-${region}&`;
  const url = `https://${region}.api.blizzard.com${p}${p.includes('?') ? '&' : '?'}${ns}${locale ? `locale=${locale}` : ''}`;
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
      if (res.ok) return { body: (await res.json()) as T, modified: Date.parse(res.headers.get('last-modified') ?? '') || Date.now() };
      if (res.status === 404) return null;
      if (i >= tries) throw new Error(`${p}: HTTP ${res.status}`);
    } catch (e) {
      if (i >= tries) throw e;
    }
    await sleep(2000 * i);
  }
}

/** Names in every language, as the API returns them when no locale is asked for. */
export type LocalizedName = Partial<Record<'en_US' | 'de_DE' | 'es_ES' | 'fr_FR' | 'pt_BR' | 'ru_RU' | 'ko_KR' | 'zh_CN' | 'zh_TW', string>>;
