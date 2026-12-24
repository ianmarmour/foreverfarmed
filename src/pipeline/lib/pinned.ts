// Forever's new dungeons that Wowhead pins mobs in on a map picture of its own: where that picture lies in the world, found by
// fitting all its pins onto the floors of the client's rooms. A mob's pins are where players looted it.
export interface Pinned {
  /** the client's map, and Wowhead's name for the dungeon's map */
  map: number;
  name: string;
  /** the picture: the world x of its top and y of its left edge, and the yards it is high and wide */
  top: number;
  left: number;
  high: number;
  wide: number;
  /** a height above every floor pins are on: they stand on the floor below it */
  above: number;
  /** the same for mobs on a lower floor: [height, who] */
  below?: [number, number[]];
}
export const PINNED: Record<string, Pinned> = {
  'Hall of Thanes': { map: 3065, name: 'The Hall of Thanes', top: 613, left: 481.8, high: 732.5, wide: 1104.7, above: 512 }, // 1,113 of 1,114 pins on a floor
  'City of Dalaran': { map: 2959, name: 'City of Dalaran', top: 578, left: 933.4, high: 797, wide: 1195.5, above: 115, below: [80, [247126, 255066, 255068, 255069, 255070, 255072, 269134]] }, // the undead: in the sewers
  'Ruins of Lordaeron': { map: 2999, name: 'Ruins of Lordaeron', top: 2677.8, left: 1472.2, high: 1611.4, wide: 2417.2, above: 74 },
  'Excavation Site: Wetlands': { map: 2998, name: 'Excavation Site: Wetlands', top: -2218.1, left: -341.7, high: 3044.7, wide: 4567, above: 174 }, // open ground: by the marsh, thicket, dig site and ruins a written guide puts each mob in
};

/** The k places a mob most likely stands, from where it was looted: its pins in k groups, each around the pin in its middle. */
export function spotsOf(pins: [number, number][], k: number): [number, number][] {
  if (!pins.length || k < 1) return [];
  const far = (a: [number, number], b: [number, number]): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const middle = (list: [number, number][]): [number, number] => { const m: [number, number] = [list.reduce((s, p) => s + p[0], 0) / list.length, list.reduce((s, p) => s + p[1], 0) / list.length]; return list.reduce((a, b) => (far(b, m) < far(a, m) ? b : a)); };
  // Start from pins far from one another, then settle.
  let spots = [middle(pins)];
  while (spots.length < Math.min(k, pins.length)) spots.push(pins.reduce((a, b) => (Math.min(...spots.map((s) => far(s, b))) > Math.min(...spots.map((s) => far(s, a))) ? b : a)));
  for (let round = 0; round < 20; round++) {
    const groups = spots.map((): [number, number][] => []);
    for (const p of pins) groups[spots.reduce((best, s, i) => (far(s, p) < far(spots[best]!, p) ? i : best), 0)]!.push(p);
    const next = groups.flatMap((g) => (g.length ? [middle(g)] : []));
    if (next.join() === spots.join()) break;
    spots = next;
  }
  return spots;
}
