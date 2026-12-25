// Deploys a folder to Cloudflare: `npm run deploy -- <folder>`. It needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, and the
// domain of the site in SITE_DOMAIN. Without a domain there is no address to check, so the site is only deployed.
import { execFileSync } from 'node:child_process';
import { retry } from '../pipeline/requests/retry.ts';
import { deploySite } from './deploy.ts';
import { createDeployments } from './deployments.ts';
import { WORKER, readDomain } from './site.ts';

const readVariable = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} first.`);
  return value;
};

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Usage: npm run deploy -- <folder>');
const log = (message: string): void => console.log(`[deploy] ${message}`);
const deployments = createDeployments({ accountId: readVariable('CLOUDFLARE_ACCOUNT_ID'), token: readVariable('CLOUDFLARE_API_TOKEN'), worker: WORKER });
/** Once more if the connection drops. */
const upload = (): Promise<void> =>
  retry(async () => { execFileSync('npx', ['cf', 'deploy', folder], { stdio: 'inherit' }); }, { attempts: 2, delay: 20_000 });

const domain = readDomain(process.env.SITE_DOMAIN);
if (domain) await deploySite({ folder, site: `https://${domain}`, deployments, upload, log });
else {
  await upload();
  log('SITE_DOMAIN is not set, so the site was deployed without a check.');
}
