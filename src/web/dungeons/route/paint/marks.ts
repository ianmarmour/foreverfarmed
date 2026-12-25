// The marks on the map besides the pulls: quests, the ways to the other parts, and the group.
import type { GroupPlace } from '../timeline.ts';
import { BOSS_EDGE } from './dots.ts';
import { paintText } from './labels.ts';
import { FONT, type Hit, type Scene, isOnPart, isOnScreen, projectMark } from './scene.ts';

const BACKGROUND = '#0e1113f0';
const QUEST_COLOR = '#ffd100';
const LINK_HEIGHT = 22;
/** The arrow points toward the way this many pixels ahead. */
const AHEAD = 9;
/** The arrow, pointing right. */
const ARROW = [[13, 0], [-9, -9], [-5, 0], [-9, 9]] as const;
/** Pixels that the word at the entrance needs to the right of the arrow. */
const ENTRANCE_ROOM = 90;

const paintCentered = (context: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string): void => {
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(text, x, y + 0.5);
};

/** Paints an exclamation mark at each quest close to the way. */
const paintStops = (scene: Scene): readonly Hit[] => {
  const { context, route } = scene;
  return route.stops.filter(({ at }) => isOnPart(scene, at)).flatMap(({ point, name, quests }): Hit[] => {
    const spot = projectMark(scene, point);
    if (!isOnScreen(scene, spot)) return [];
    context.beginPath();
    context.arc(spot.x, spot.y, 8.5, 0, 2 * Math.PI);
    context.fillStyle = BACKGROUND;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = QUEST_COLOR;
    context.stroke();
    paintCentered(context, '!', spot.x, spot.y, `800 13px ${FONT}`, QUEST_COLOR);
    return [{ x: spot.x, y: spot.y, radius: 11, title: name, text: quests, pull: null, part: null }];
  });
};

/** Paints where the way comes from another part of the map, and where it goes on to one. */
const paintPartLinks = (scene: Scene): readonly Hit[] => {
  const { context, part, route: { partStarts }, timeline: { track } } = scene;
  if (part === null) return [];
  const links = [
    { to: part - 1, word: 'From', entry: track.find((entry) => entry.part === part) },
    { to: part + 1, word: 'To', entry: track.findLast((entry) => entry.part === part) },
  ];
  return links.filter(({ to }) => partStarts[to] !== undefined).flatMap(({ to, word, entry }): Hit[] => {
    if (!entry) return [];
    const { x, y } = projectMark(scene, entry.point, 0);
    const text = `${word} part ${to + 1}`;
    const font = `600 12px ${FONT}`;
    context.font = font;
    const width = context.measureText(text).width + 16;
    context.beginPath();
    context.roundRect(x - width / 2, y - LINK_HEIGHT / 2, width, LINK_HEIGHT, LINK_HEIGHT / 2);
    context.fillStyle = BACKGROUND;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = '#f2c14e';
    context.stroke();
    paintCentered(context, text, x, y, font, BOSS_EDGE);
    return [{ x, y, radius: 14, title: text, text: '', pull: null, part: to }];
  });
};

/** Which way the group walks on the screen, in radians. */
const findHeading = (scene: Scene, { x, y }: { readonly x: number; readonly y: number }, passed: number): number => {
  const ahead = scene.timeline.track.slice(passed + 1);
  const next = ahead.map(({ point }) => projectMark(scene, point, 0)).find((spot) => Math.hypot(spot.x - x, spot.y - y) >= AHEAD);
  const last = ahead.at(-1);
  const goal = next ?? (last && projectMark(scene, last.point, 0));
  return goal ? Math.atan2(goal.y - y, goal.x - x) : 0;
};

/** Paints the group as an arrow along the way. */
const paintGroup = (scene: Scene, group: GroupPlace): void => {
  const { context, lens: { viewport }, part, time } = scene;
  if (part !== null && group.part !== part) return;
  const { x, y } = projectMark(scene, group.point, 1.5);
  context.save();
  context.translate(x, y);
  context.rotate(findHeading(scene, { x, y }, group.passed));
  context.beginPath();
  for (const [forward, aside] of ARROW) context.lineTo(forward, aside);
  context.closePath();
  context.fillStyle = '#fff';
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = '#111';
  context.stroke();
  context.restore();
  if (time > 0) return;
  const isLeft = x + ENTRANCE_ROOM > viewport.width;
  paintText(context, { text: 'Entrance', x: isLeft ? x - 16 : x + 16, y, align: isLeft ? 'right' : 'left' }, '#fff');
};

export { paintGroup, paintPartLinks, paintStops };
