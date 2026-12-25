// Which versions of the Worker get the site's visitors.
import { z } from 'zod';

/** A version of the Worker, and the share of the visitors that get it. */
interface VersionShare {
  readonly versionId: string;
  readonly percentage: number;
}

/** What is known of a Worker's deployments, and how to change them. */
interface Deployments {
  /** Finds the versions that visitors get now, or null before the first deployment. */
  readonly findLive: () => Promise<readonly VersionShare[] | null>;
  /** Gives visitors these versions again. */
  readonly restore: (versions: readonly VersionShare[]) => Promise<void>;
}

/** Options for {@link createDeployments}. */
interface DeploymentsOptions {
  readonly accountId: string;
  readonly token: string;
  readonly worker: string;
}

/** The answer has the newest deployment first. */
const answerSchema = z.object({
  result: z.object({
    deployments: z.array(z.object({ versions: z.array(z.object({ version_id: z.string(), percentage: z.number() })) })),
  }),
});

const createDeployments = ({ accountId, token, worker }: DeploymentsOptions): Deployments => {
  const address = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${worker}/deployments`;
  const send = (request: RequestInit): Promise<Response> =>
    fetch(address, { ...request, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  const checkAnswer = async (response: Response): Promise<void> => {
    if (!response.ok) throw new Error(`Cloudflare answered HTTP ${response.status}: ${await response.text()}`);
  };
  return {
    findLive: async () => {
      const response = await send({ method: 'GET' });
      // The first deployment makes the Worker.
      if (response.status === 404) return null;
      await checkAnswer(response);
      const [live] = answerSchema.parse(await response.json()).result.deployments;
      return live?.versions.map(({ version_id: versionId, percentage }) => ({ versionId, percentage })) ?? null;
    },
    restore: async (versions) => {
      const shares = versions.map(({ versionId, percentage }) => ({ version_id: versionId, percentage }));
      await checkAnswer(await send({ method: 'POST', body: JSON.stringify({ strategy: 'percentage', versions: shares }) }));
    },
  };
};

export { createDeployments };
export type { Deployments, VersionShare };
