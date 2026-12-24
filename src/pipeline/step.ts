// What a step of the data refresh looks like. run.ts runs them.

type StepName = 'loot' | 'auctions' | 'icons' | 'tips' | 'maps' | 'nodes' | 'dungeons' | 'dungeon-routes' | 'paths' | 'minimap' | 'routes';

/** What every step gets from the runner. */
interface PipelineContext {
  /** Where the site's data files go. */
  readonly dataFolder: string;
  /** Where a step keeps what it needs in the next run. */
  readonly stateFolder: string;
  readonly log: (message: string) => void;
}

/** One stage of the data refresh. */
interface PipelineStep {
  /** The name used on the command line, such as `nodes`. */
  readonly name: StepName;
  /** Does the work, and throws if an input is missing or invalid. */
  readonly run: (context: PipelineContext) => Promise<void>;
}

export type { PipelineContext, PipelineStep, StepName };
