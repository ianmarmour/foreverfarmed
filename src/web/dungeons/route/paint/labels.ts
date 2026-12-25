// The numbers of the pulls and the names of the bosses.
import { createPullColor } from '../colors.ts';
import { type PlacedName, type PlacedTag, placeNames, placeTags } from '../tags.ts';
import { BOSS_EDGE, DARK } from './dots.ts';
import { findReach } from './pulls.ts';
import { FONT, type Hit, type Scene, type ScenePull, describePull, findScale, isOnScreen, projectMark } from './scene.ts';

/** A tag and the pull that it belongs to. */
interface ShownTag extends PlacedTag {
  readonly scenePull: ScenePull;
}

const NAME_FONT = `600 13px ${FONT}`;
/** The radius of a boss's tag on the map of a full clear, which has no numbers. */
const PLAIN_RADIUS = 6.5;

/** Writes a text with a dark edge, so that it reads on any map. */
const paintText = (context: CanvasRenderingContext2D, { text, x, y, align }: PlacedName, color: string): void => {
  context.font = NAME_FONT;
  context.textAlign = align;
  context.textBaseline = 'middle';
  context.lineWidth = 4;
  context.strokeStyle = `${DARK}e8`;
  context.strokeText(text, x, y);
  context.fillStyle = color;
  context.fillText(text, x, y);
};

const paintTag = ({ context, route: { isFullClear } }: Scene, { x, y, pull, isBoss, scenePull }: ShownTag, size: number): Hit => {
  const bossRadius = isBoss ? size + 2.5 : size;
  const radius = isFullClear ? PLAIN_RADIUS : bossRadius;
  const { bossName, text } = scenePull.pull;
  context.globalAlpha = scenePull.isDone ? 0.5 : 1;
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fillStyle = isFullClear ? '#d9a441' : createPullColor(pull, 66);
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = isBoss ? BOSS_EDGE : DARK;
  context.stroke();
  if (!isFullClear) {
    context.fillStyle = DARK;
    context.font = `800 ${Math.round(radius * 1.2)}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(pull + 1), x, y + 0.5);
  }
  context.globalAlpha = 1;
  return isFullClear
    ? { x, y, radius: radius + 2, title: bossName ?? '', text: '', pull: null, part: null }
    : { x, y, radius: radius + 2, title: describePull(pull, bossName), text, pull, part: null };
};

/** Gives the pulls their tags. A boss's tag is on the boss, and the others are on the edge of their areas. */
const placeSceneTags = (scene: Scene, pulls: readonly ScenePull[], size: number): readonly ShownTag[] => {
  const wishes = pulls
    .filter(({ pull }) => pull.bossName !== null || !scene.route.isFullClear)
    .map(({ index, pull: { bossName, dots }, spots }) => {
      const bosses = bossName === null ? [] : dots.filter(({ isBoss }) => isBoss).map(({ point }) => projectMark(scene, point));
      return { pull: index, isBoss: bossName !== null, isPointed: index === scene.pointedPull, points: bosses.length > 0 ? bosses : spots };
    })
    .filter(({ points }) => points.every((spot) => isOnScreen(scene, spot)));
  const byIndex = new Map(pulls.map((pull) => [pull.index, pull]));
  return placeTags(wishes, { crowd: pulls.flatMap(({ spots }) => spots), size, reach: findReach(scene) }).flatMap((tag): ShownTag[] => {
    const scenePull = byIndex.get(tag.pull);
    return scenePull ? [{ ...tag, scenePull }] : [];
  });
};

/** Paints the numbers of the pulls and the names of the bosses. */
const paintLabels = (scene: Scene, pulls: readonly ScenePull[]): readonly Hit[] => {
  const { context, lens: { viewport }, pointedPull } = scene;
  const size = Math.max(6.5, Math.min(10, 4 + 4 * findScale(scene)));
  const tags = placeSceneTags(scene, pulls, size);
  const hits = tags.map((tag) => paintTag(scene, tag, size));
  context.font = NAME_FONT;
  const names = tags.flatMap(({ x, y, pull, scenePull: { pull: { bossName } } }) =>
    (bossName === null ? [] : [{ x, y, text: bossName, width: context.measureText(bossName).width, isPointed: pull === pointedPull }]));
  for (const name of placeNames(names, tags, viewport)) paintText(context, name, BOSS_EDGE);
  return hits;
};

export { paintLabels, paintText };
