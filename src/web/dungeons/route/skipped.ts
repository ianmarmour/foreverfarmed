// Which part of the map shows each pack that the run leaves standing.
import type { Route, SkippedDots } from './route.ts';
import { findPart, measureFlat } from './timeline.ts';

/** Yards up or down that are still the same floor. */
const STOREY = 9;
/** What a yard to another floor counts, against one on the same floor. */
const STOREY_COST = 6;
/** A pack this many yards from the way is over or under it. */
const BESIDE = 34;
/** A picture's pixels are read at this share of its size. */
const SAMPLE_SHARE = 1 / 4;
/** A pixel that is less opaque than this shows no room. */
const LEAST_ALPHA = 60;

/** The part whose way comes closest to a pack, or null for a pack over or under a way that never comes to its floor. */
const findSkippedPart = ({ way, partStarts }: Route, { dots: [dot] }: SkippedDots): number | null => {
  if (!dot) return null;
  const distances = way.map((point, at) => {
    const climb = Math.abs(point.height - dot.point.height);
    const aside = measureFlat(point, dot.point);
    return { at, climb, aside, cost: aside + STOREY_COST * Math.max(0, climb - STOREY) };
  });
  const [first, ...others] = distances;
  if (!first) return null;
  const nearest = others.reduce((best, distance) => (distance.cost < best.cost ? distance : best), first);
  return nearest.climb > STOREY * 1.5 && distances.some(({ aside }) => aside < BESIDE) ? null : findPart(partStarts, nearest.at);
};

/** Reads whether a picture shows a room at a place, from its opacity. */
const createRoomFinder = (picture: HTMLImageElement, [width, length]: Route['size']): ((dot: SkippedDots['dots'][number]) => boolean) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(picture.naturalWidth * SAMPLE_SHARE);
  canvas.height = Math.ceil(picture.naturalHeight * SAMPLE_SHARE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return () => true;
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return ({ point: { east, south } }) => {
    const column = Math.floor((east / width) * canvas.width);
    const row = Math.floor((south / length) * canvas.height);
    return (data[(row * canvas.width + column) * 4 + 3] ?? 0) > LEAST_ALPHA;
  };
};

export { createRoomFinder, findSkippedPart };
