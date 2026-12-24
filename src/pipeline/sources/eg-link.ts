// What players of the EG Link add-on got from plants and veins, on each version of the game. Data from Efficient Games
// (https://efficient.games), licensed under CC BY 4.0. https://github.com/JIVESCORP/eg-link-output-wowf
import { z } from 'zod';
import type { PipelineContext } from '../step.ts';
import { compareBuilds } from './build.ts';
import { readOptionalSource } from './source-file.ts';

/** What players got from one kind of node. */
interface NodeGathers {
  readonly nodeId: number;
  /** The number of times that it was gathered. */
  readonly gathers: number;
  /** The units of each item in all of them. */
  readonly units: ReadonlyMap<number, number>;
}

const FOLDER = 'https://raw.githubusercontent.com/JIVESCORP/eg-link-output-wowf/main/data';
const MOST_BUILDS = 8;

const indexSchema = z.object({ products: z.object({ wowf: z.record(z.string(), z.object({ loot: z.unknown().optional() })).default({}) }) });
const lootSchema = z.object({
  sources: z.record(z.string(), z.object({ windows: z.number(), items: z.record(z.string(), z.object({ quantity: z.number().default(0) })).default({}) })),
});

/** Reads the kinds of node. A key is `object:1234|spell:5678`, and players in a group have one of their own. */
const parseGathers = (text: string): readonly NodeGathers[] =>
  Object.entries(lootSchema.parse(JSON.parse(text)).sources).flatMap(([key, { windows, items }]) => {
    const [, nodeId] = /^object:(\d+)\|spell:/.exec(key) ?? [];
    if (!nodeId) return [];
    return [{ nodeId: Number(nodeId), gathers: windows, units: new Map(Object.entries(items).map(([itemId, { quantity }]) => [Number(itemId), quantity])) }];
  });

/** The gathers on each version of the game from `oldest` on, the newest version first. */
const readGathers = async (oldest: string, context: PipelineContext): Promise<readonly (readonly NodeGathers[])[]> => {
  const index = await readOptionalSource({ url: `${FOLDER}/index.json`, name: 'eglink/index.json' }, context);
  if (!index) return [];
  const builds = Object.entries(indexSchema.parse(JSON.parse(index)).products.wowf)
    .filter(([build, { loot }]) => loot !== undefined && compareBuilds(build, oldest) >= 0)
    .map(([build]) => build)
    .toSorted((first, second) => compareBuilds(second, first));
  const gathers: (readonly NodeGathers[])[] = [];
  for (const build of builds.slice(0, MOST_BUILDS)) {
    const text = await readOptionalSource({ url: `${FOLDER}/wowf/${build}/loot.json`, name: `eglink/${build}.json` }, context);
    if (text) gathers.push(parseGathers(text));
  }
  return gathers;
};

export { readGathers };
export type { NodeGathers };
