// How the player gathers, as the browser remembers it: apart for each profession, because the skills of a character differ.
import { z } from 'zod';
import type { GatherSettings, GatheringGloves } from '../../domain/loop.ts';
import type { Profession } from '../../schema/gathering.ts';
import { allowMissing, allowOneOf, storedJson } from './saved-json.ts';
import { TRAVEL_SPEEDS } from './saved-settings.ts';

/** The settings that each profession has for itself. */
type GatherChoice = Pick<GatherSettings, 'skill' | 'speed' | 'fall' | 'gloves' | 'bountifulHarvest'>;

/** The names that the settings are saved under. */
const GATHERING_KEYS: Readonly<Record<Profession, string>> = { herbalism: 'ff:herbs', mining: 'ff:ores' };
const MOST_SKILL = 300;
/** The ranks of Bountiful Harvest, 0 for a character without it. */
const HARVEST_RANKS: readonly number[] = [0, 1, 2, 3, 4, 5];
const FALLS: readonly number[] = [0, 1, 2];

const gloveSchema = z.enum(['0', '2', '5', 'lotus']);
/** What the gloves are saved as. */
const SAVED_GLOVES: Readonly<Record<GatheringGloves, z.infer<typeof gloveSchema>>> = { none: '0', skill2: '2', skill5: '5', lotus: 'lotus' };
const GLOVES: Readonly<Record<z.infer<typeof gloveSchema>, GatheringGloves>> = { 0: 'none', 2: 'skill2', 5: 'skill5', lotus: 'lotus' };

const savedSchema = z.object({
  skill: allowMissing(z.number().min(1)),
  speed: allowOneOf(TRAVEL_SPEEDS),
  fall: allowOneOf(FALLS),
  glove: allowMissing(gloveSchema),
  bounty: allowOneOf(HARVEST_RANKS),
});

/** The choice in a saved text, with a default for everything that is missing or makes no sense. */
const readGatherChoice = (saved: string | null, profession: Profession): GatherChoice => {
  const { data = {} } = storedJson.pipe(savedSchema).safeParse(saved ?? '{}');
  const gloves = GLOVES[data.glove ?? '0'];
  return {
    skill: Math.min(MOST_SKILL, data.skill ?? MOST_SKILL),
    speed: data.speed ?? 11.2,
    fall: data.fall ?? 1,
    // Lotus Claw is for herbs only.
    gloves: gloves === 'lotus' && profession === 'mining' ? 'none' : gloves,
    bountifulHarvest: data.bounty ?? 0,
  };
};

const writeGatherChoice = ({ skill, speed, fall, gloves, bountifulHarvest }: GatherChoice): string => {
  const saved: z.input<typeof savedSchema> = { skill, speed, fall, glove: SAVED_GLOVES[gloves], bounty: bountifulHarvest };
  return JSON.stringify(saved);
};

export { GATHERING_KEYS, HARVEST_RANKS, MOST_SKILL, readGatherChoice, writeGatherChoice };
export type { GatherChoice };
