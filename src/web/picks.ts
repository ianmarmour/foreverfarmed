// What an hour of riding a gathering loop over and over finds, alone in the zone. Used by the page and by the route finder
// (src/pipeline/lib/routes.ts), so that both say the same.
//
// A zone's nodes of a kind belong to pools: a pool keeps a few nodes up over many spots, and one that's picked comes back
// after its respawn at any of the pool's spots. So a loop finds it again only as often as the pool's spots are on the loop
// (on), and what comes back elsewhere stays there. Of the first nodes, up * on are on the loop, all picked within a lap; up *
// on² are picked a second time, a respawn later, and so on. A layer swap starts over with every node up.

export interface Patch {
  /** nodes the pool keeps up */
  up: number;
  /** the share of its spots on the loop */
  on: number;
  /** seconds until a picked node is back somewhere in the pool */
  respawn: number;
  /** seconds a node takes: gathering, remounting, the fight at the spot */
  secs: number;
}

/** Nodes an hour of a pool with one node up, for laps of `lap` seconds. */
export function found(on: number, respawn: number, lap: number, swaps: number): number {
  const stretch = 3600 / (swaps + 1); // seconds on a layer
  let sum = 0, share = 1;
  for (let n = 1; (n - 1) * respawn < stretch && n < 40; n++) {
    share *= on;
    // Its nth pick comes after n - 1 respawns and n waits for the loop to pass, of half a lap each, give or take.
    const wait = (n - 1) * respawn + (n * lap) / 2;
    sum += share * Math.max(0, Math.min(1, 0.5 + (stretch - wait) / (Math.sqrt(n) * lap)));
  }
  return sum * (swaps + 1);
}

/** Seconds a lap takes on average, and the nodes an hour of each patch. The more is found, the more stops, the longer a lap. */
export function hourOf(rideSecs: number, patches: Patch[], swaps: number): { lap: number; nodes: number[] } {
  let lap = rideSecs + patches.reduce((s, p) => s + p.up * p.on * p.secs, 0), nodes: number[] = [];
  for (let i = 0; i < 12; i++) {
    nodes = patches.map((p) => p.up * found(p.on, p.respawn, lap, swaps));
    const stopped = nodes.reduce((s, n, k) => s + n * patches[k]!.secs, 0);
    lap = (lap + rideSecs + (stopped * lap) / 3600) / 2;
  }
  return { lap, nodes };
}
