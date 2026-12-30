// Tells the new mobs that there is only one of. NorgannonDB has every place where a player saw a mob, so one that walks about
// has many places there, and would count as many mobs.
import type { RecordedMob } from '../sources/drop-tables.ts';

/** What tells a single mob from the others. */
interface SingleMobFacts {
  readonly recorded: RecordedMob | undefined;
  /** The mobs that quests ask for one of. */
  readonly singleTargets: ReadonlySet<number>;
}

/** Mobs with the name of one creature that no quest asks for. */
const NAMED_MOBS: ReadonlySet<number> = new Set([
  222286, // Namida Grimtotem
  248278, // Croaky
  248299, // Elmpaw
  251461, // Altairus
  253394, // Corpsefeeder
  256966, // Skypriest Aanders
  257079, // Cavalry Scout Alturin
  258963, // Hurley
  259875, // Chieftain Deeproar
  260225, // Bloodsnout
  260419, // Slugjaw
  260444, // Tyaeha Darkoath
  260466, // Grubbub
  260826, // Zarrat Wormwing
  263569, // Bryanna Embreeze
  266357, // Barton
  266851, // Ukorsbane
  266852, // Halikor
  267182, // Ve'han Talongrasp
  270294, // Baron Marinous
  275767, // Herak the Pillager
]);

/**
 * Whether there is only one of a mob: a quest asks for one, and most players killed it once. Of the 1.12 mobs where both are
 * true, 95% have a single spawn. A quest alone doesn't tell, because some want one item from any mob of a camp.
 */
const isSingleMob = (mobId: number, { recorded, singleTargets }: SingleMobFacts): boolean =>
  NAMED_MOBS.has(mobId) || (singleTargets.has(mobId) && recorded?.killsPerPlayer === 1);

export { isSingleMob };
