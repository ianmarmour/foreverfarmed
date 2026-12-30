// Finds the mobs that quests ask for just one of.

/** One thing that a quest asks for, with how many in the comment behind it, such as `-- 0/1 Prismatic Shell`. */
const OBJECTIVE = /objective\(\d+, \{\s*--\s*0\/(?<count>\d+)[^\n]*\n(?<body>[\s\S]*?)\n\t*\}\)/g;
/** The only mob that an objective is about. */
const TARGET = /\scr = (?<drops>\d+)|provider = \{ "n", (?<dies>\d+) \}/g;
/** The start of a list of mobs, any of which will do. */
const CHOICE = /\bcrs = /;

/** The mobs that an objective names, unless any of several will do. */
const listTargets = (body: string): readonly number[] =>
  CHOICE.test(body) ? [] : [...body.matchAll(TARGET)].map(({ groups }) => Number(groups?.drops ?? groups?.dies));

/** Reads the mobs that the quests of all files ask for one of, and never for more. */
const findSingleTargets = (texts: readonly string[]): ReadonlySet<number> => {
  const objectives = texts.flatMap((text) => [...text.matchAll(OBJECTIVE)].map(({ groups }) => ({ count: Number(groups?.count), mobIds: listTargets(groups?.body ?? '') })));
  const several = new Set(objectives.filter(({ count }) => count !== 1).flatMap(({ mobIds }) => mobIds));
  return new Set(objectives.flatMap(({ mobIds }) => mobIds).filter((mobId) => !several.has(mobId)));
};

export { findSingleTargets };
