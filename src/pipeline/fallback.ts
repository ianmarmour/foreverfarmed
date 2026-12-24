import type { PipelineContext } from './step.ts';

/** Something to try, and what to use in its place. */
interface Attempt<Result> {
  readonly task: () => Promise<Result>;
  /** What the log says when it fails, such as `us-110 keeps its last prices`. */
  readonly consequence: string;
  readonly fallback: Result;
}

/** Tries a task that the refresh can do without, so that one server being down doesn't hold back everything else. */
const attempt = async <Result>({ log }: Pick<PipelineContext, 'log'>, { task, consequence, fallback }: Attempt<Result>): Promise<Result> => {
  try {
    return await task();
  } catch (error) {
    log(`${consequence}: ${error instanceof Error ? error.message : String(error)}`);
    return fallback;
  }
};

export { attempt };
