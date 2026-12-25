import { setTimeout } from 'node:timers/promises';

/** How often to try, and the milliseconds to wait after the first failure. Each later wait is that much longer. */
interface RetryLimits {
  readonly attempts: number;
  readonly delay: number;
}

/** Runs a task again when it fails, and throws the last error. */
const retry = async <Result>(task: () => Promise<Result>, limits: RetryLimits, attempt = 1): Promise<Result> => {
  try {
    return await task();
  } catch (error) {
    if (attempt >= limits.attempts) throw error;
    await setTimeout(limits.delay * attempt);
    return retry(task, limits, attempt + 1);
  }
};

export { retry };
export type { RetryLimits };
