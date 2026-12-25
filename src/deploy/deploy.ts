// Deploys the site, and goes back to the version before when the new one doesn't work.
import type { RetryLimits } from '../pipeline/requests/retry.ts';
import type { Deployments } from './deployments.ts';
import { checkDeployment, checkPrices } from './health.ts';

/** Options for {@link deploySite}. */
interface DeployOptions {
  /** The folder with the site. */
  readonly folder: string;
  /** Where visitors find the site, such as `https://foreverfarmed.com`. */
  readonly site: string;
  readonly deployments: Deployments;
  /** Sends the folder to Cloudflare, which then serves it. */
  readonly upload: () => Promise<void>;
  readonly log: (message: string) => void;
  /** How long to wait for the new version. */
  readonly patience?: RetryLimits;
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Finds what is wrong with something that a check looks at, or null when it passes. */
const findProblem = (check: Promise<void>): Promise<string | null> => check.then(() => null, describeError);

const deploySite = async ({ folder, site, deployments, upload, log, patience }: DeployOptions): Promise<void> => {
  const before = await deployments.findLive();
  // When the site can't be reached before the deployment either, going back wouldn't help.
  const oldProblem = await findProblem(checkPrices(site));
  if (oldProblem) log(`The site had a problem before: ${oldProblem}`);
  await upload();
  const problem = await findProblem(checkDeployment(site, folder, patience));
  if (!problem) return log('The site serves the new version.');
  if (!before || oldProblem) throw new Error(`The new version doesn't work, and there is none to go back to. ${problem}`);
  log(`The new version doesn't work: ${problem}`);
  await deployments.restore(before);
  throw new Error(`The new version doesn't work, so the site is back at the one before. ${problem}`);
};

export { deploySite };
