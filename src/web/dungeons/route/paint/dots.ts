import type { RouteDot } from '../route.ts';
import { type Hit, type Scene, findScale, isOnScreen, projectMark } from './scene.ts';

/** How the mobs of a pack look, and what they say. */
interface DotLook extends Pick<Hit, 'pull' | 'text'> {
  /** What they are called, or null for their own names. */
  readonly title: string | null;
  readonly color: string;
  readonly alpha: number;
}

/** The mobs on the map of a full clear. */
const MOB_COLOR = '#f2c14e';
const BOSS_EDGE = '#f2cd7a';
const DARK = '#0b0e10';

/** Paints the mobs of a pack. Bosses are larger. */
const paintDots = (scene: Scene, dots: readonly RouteDot[], { title, text, pull, color, alpha }: DotLook): readonly Hit[] => {
  const { context } = scene;
  const scale = findScale(scene);
  context.globalAlpha = alpha;
  const hits = dots.flatMap(({ point, isBoss, name }): Hit[] => {
    const spot = projectMark(scene, point);
    if (!isOnScreen(scene, spot)) return [];
    const radius = (isBoss ? 6.5 : 3.4) * scale;
    context.beginPath();
    context.arc(spot.x, spot.y, radius, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = isBoss ? 2.2 : 1;
    context.strokeStyle = isBoss ? BOSS_EDGE : DARK;
    context.stroke();
    return [{ x: spot.x, y: spot.y, radius: radius + 4, title: title ?? name, text, pull, part: null }];
  });
  context.globalAlpha = 1;
  return hits;
};

/** Paints the packs that the run leaves standing. */
const paintSkipped = (scene: Scene): readonly Hit[] => {
  const { route: { skipped, isFullClear }, skippedParts, part } = scene;
  return skipped
    .filter((_, index) => part === null || skippedParts[index] === part)
    .flatMap(({ dots, text }) => paintDots(scene, dots, isFullClear
      ? { title: null, text: '', pull: null, color: MOB_COLOR, alpha: 1 }
      : { title: 'Skipped', text, pull: null, color: '#7d868e', alpha: 0.6 }));
};

export { BOSS_EDGE, DARK, MOB_COLOR, paintDots, paintSkipped };
