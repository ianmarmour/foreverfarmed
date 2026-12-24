// Reads the Battle.net API. It signs in with BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET, or without them where a network
// proxy adds the credentials.
import { z } from 'zod';
import { retry } from './retry.ts';

/** What to ask for. */
interface BlizzardRequest {
  readonly region: string;
  /** The path of the API, such as `/data/wow/item/19019`. */
  readonly path: string;
  readonly namespace: string;
  /** Leave it out to get names in every language. */
  readonly locale?: string;
}

interface BlizzardAnswer<Body> {
  readonly body: Body;
  /** When Blizzard published it, in milliseconds. */
  readonly modifiedAt: number;
}

const RETRIES = { attempts: 3, delay: 2000 };
const tokenSchema = z.object({ access_token: z.string().min(1) });

/** Names in the page's languages, as the API gives them when a request has no locale. It also sends locales that the page doesn't have. */
const localizedNameSchema = z
  .object({ en_US: z.string(), de_DE: z.string(), es_ES: z.string(), fr_FR: z.string(), pt_BR: z.string(), ru_RU: z.string(), ko_KR: z.string(), zh_CN: z.string(), zh_TW: z.string() })
  .partial();

const createHeaders = (): Record<string, string> => {
  const { BLIZZARD_CLIENT_ID: id, BLIZZARD_CLIENT_SECRET: secret } = process.env;
  const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
  return id && secret ? { ...form, Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` } : form;
};

/** Signs in, and returns the token that each request needs. */
const fetchToken = async (): Promise<string> => {
  const response = await fetch('https://oauth.battle.net/token', { method: 'POST', headers: createHeaders(), body: 'grant_type=client_credentials' });
  if (!response.ok) throw new Error(`Battle.net refused to sign in: HTTP ${response.status}.`);
  return tokenSchema.parse(await response.json()).access_token;
};

const createAddress = ({ region, path, namespace, locale }: BlizzardRequest): string => {
  const query = new URLSearchParams({ namespace, ...(locale && { locale }) });
  return `https://${region}.api.blizzard.com${path}?${query}`;
};

/** Asks Blizzard for something, and returns null when it doesn't exist. */
const fetchBlizzard = async <Body>(token: string, request: BlizzardRequest, schema: z.ZodType<Body>): Promise<BlizzardAnswer<Body> | null> => {
  const answer = await retry(async () => {
    const response = await fetch(createAddress(request), { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Blizzard's ${request.path} failed: HTTP ${response.status}.`);
    const body: unknown = await response.json();
    return { body, modifiedAt: Date.parse(response.headers.get('last-modified') ?? '') || Date.now() };
  }, RETRIES);
  return answer && { body: schema.parse(answer.body), modifiedAt: answer.modifiedAt };
};

export { fetchBlizzard, fetchToken, localizedNameSchema };
export type { BlizzardAnswer, BlizzardRequest };
