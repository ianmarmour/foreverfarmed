// Small made-up zones, for the tests of the loops.
import { measureDistance, measureScale } from '../../domain/zone.ts';
import type { NodeType } from '../../schema/gathering.ts';
import { createType } from '../nodes/samples.ts';
import type { ZonePaths } from '../paths/paths-file.ts';
import type { LoopSettings, ZoneFacts } from './gather-sites.ts';
import { type LoopField, createLoopField } from './search/loop-field.ts';

/** A place on the zone map in percent, which is 10 yards, and the kinds of node that grow there. */
type SketchedSite = readonly [x: number, y: number, ...nodeIds: number[]];

const [HERB, LOTUS, VEIN] = [1, 2, 3];
const BOX = [0, 0, 1000, 1000] as const;
/** Sites have paths to each other up to this many yards. */
const PATH_YARDS = 400;
/** A herb earns one gold, a lotus ten, and a vein five. */
const COPPER = new Map([[HERB, 10_000], [LOTUS, 100_000], [VEIN, 50_000]]);

const SETTINGS: LoopSettings = { profession: 'herbalism', skill: 300, speed: 10, fall: 0, layerSwaps: 0 };

/** A kind of node that gives one item, whose ID is that of the node. */
const createNode = (nodeId: number, changes: Partial<NodeType> = {}): NodeType => createType({ yields: [{ itemId: nodeId, chance: 100, units: 1, amounts: null }], ...changes });

/** Creates straight paths over flat ground between all sites that are close to each other. */
const createPaths = (sites: readonly SketchedSite[]): Pick<ZoneFacts, 'paths' | 'lines'> => {
  const lines: number[][] = [];
  const legs = sites.map(([x, y], index) => {
    const others = sites.flatMap(([otherX, otherY], site) => {
      const rideYards = measureDistance(measureScale(BOX), { x, y }, { x: otherX, y: otherY });
      if (site === index || rideYards > PATH_YARDS) return [];
      const line = lines.push([x * 100, y * 100, otherX * 100, otherY * 100]) - 1;
      return [{ site, rideYards, swimYards: 0, line, mobSeconds: 0, mobHealth: 0 }];
    });
    return [index, others.toSorted((first, second) => first.rideYards - second.rideYards)] as const;
  });
  return { paths: { falls: [0], legs: [new Map(legs)], fights: new Map() }, lines };
};

/** Creates a zone where a node of each kind is up at every other site on average. */
const createFacts = (sites: readonly SketchedSite[], changes: Partial<ZonePaths> = {}): ZoneFacts => {
  const { paths, lines } = createPaths(sites);
  return {
    zone: { mapId: 1, box: BOX, sites: sites.map(([x, y, ...nodeIds]) => ({ x, y, nodeIds, height: null })), shareUp: new Map([[HERB, 0.5], [LOTUS, 0.5], [VEIN, 0.5]]), pools: null },
    types: new Map([[HERB, createNode(HERB, { skill: 150 })], [LOTUS, createNode(LOTUS, { skill: 300 })], [VEIN, createNode(VEIN, { profession: 'mining' })]]),
    paths: { ...paths, ...changes },
    lines,
    findPrice: (itemId) => COPPER.get(itemId) ?? 0,
  };
};

/** Creates the field of a zone whose sites can all reach each other. */
const createField = (sites: readonly SketchedSite[], settings: Partial<LoopSettings> = {}): LoopField => {
  const field = createLoopField(createFacts(sites), { ...SETTINGS, ...settings }, new Map());
  if (!field) throw new Error('There is nothing to ride between.');
  return field;
};

/** Creates herbs at even distances around the middle of the map. */
const createRing = (count: number, radius: number): readonly SketchedSite[] =>
  Array.from({ length: count }, (_, index): SketchedSite => {
    const angle = (2 * Math.PI * index) / count;
    return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle), HERB];
  });

export { HERB, LOTUS, SETTINGS, VEIN, createFacts, createField, createNode, createRing };
export type { SketchedSite };
