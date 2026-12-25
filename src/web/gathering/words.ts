// The tabs that show gathering loops, and the words that differ between them.
import type { Profession } from '../../schema/gathering.ts';

/** A tab with the loops of one profession. */
type GatheringTab = 'herbing' | 'mining';

/** What the page calls things in one profession. */
interface GatheringWords {
  readonly tab: GatheringTab;
  readonly skill: string;
  /** What grows at a spot, one and several. */
  readonly node: string;
  readonly nodes: string;
  /** What its loops pass, as the panel says it. */
  readonly spots: string;
  readonly gathering: string;
  /** The heading over what a loop gives. */
  readonly items: string;
  readonly item: string;
  readonly nodesPerHour: string;
  readonly topItems: string;
  /** What stands before the names of what can be at a spot. */
  readonly can: string;
  readonly search: string;
  readonly emptySearch: string;
}

const WORDS: Readonly<Record<Profession, GatheringWords>> = {
  herbalism: {
    tab: 'herbing',
    skill: 'Herbalism',
    node: 'plant',
    nodes: 'plants',
    spots: 'herb spots',
    gathering: 'picking',
    items: 'Herbs',
    item: 'Herb',
    nodesPerHour: 'Plants / Hour',
    topItems: 'Top Herbs',
    can: 'Can grow',
    search: 'Search zones or herbs…',
    emptySearch: 'No zone or herb matches. Try another search.',
  },
  mining: {
    tab: 'mining',
    skill: 'Mining',
    node: 'vein',
    nodes: 'veins',
    spots: 'ore veins',
    gathering: 'mining',
    items: 'Ore',
    item: 'Item',
    nodesPerHour: 'Veins / Hour',
    topItems: 'Top Ore',
    can: 'Can be',
    search: 'Search zones or ore…',
    emptySearch: 'No zone or ore matches. Try another search.',
  },
};

const PROFESSIONS: Readonly<Record<GatheringTab, Profession>> = { herbing: 'herbalism', mining: 'mining' };

export { PROFESSIONS, WORDS };
export type { GatheringTab, GatheringWords };
