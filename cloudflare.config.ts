// The Cloudflare Worker that serves the site: an assets-only Worker (no server code) holding dist/site, deployed with
// `npm run deploy` (see .github/workflows/site.yml). Set the repository variable SITE_DOMAIN (for example
// foreverfarmed.com, a domain on the same Cloudflare account) to serve the site there; without it the site is on
// the Worker's workers.dev address.
import { defineConfig } from 'cf/config';
import { WORKER, readDomain } from './src/deploy/site.ts';

const domain = readDomain(process.env.SITE_DOMAIN);

export default defineConfig({
  worker: {
    name: WORKER,
    compatibilityDate: '2026-12-20',
    ...(domain ? { domains: [domain] } : {}),
    // Page paths (/herbing/felwood, /item/8846, ...) have no file of their own: they get index.html, the app.
    assets: { notFoundHandling: 'single-page-application' },
  },
});
