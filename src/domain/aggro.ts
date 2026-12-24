/** The level of the character that the site works everything out for. */
const PLAYER_LEVEL = 60;

/** The yards from which a mob attacks a player. */
const findAggroRadius = (mobLevel: number): number => Math.max(5, 20 + mobLevel - PLAYER_LEVEL);

export { PLAYER_LEVEL, findAggroRadius };
