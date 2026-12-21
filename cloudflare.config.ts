// The Cloudflare Worker that serves the site: an assets-only Worker (no server code) holding public/, deployed with
// `cf deploy ./public` (see .github/workflows/site.yml). Set the repository variable SITE_DOMAIN (for example
// foreverfarmed.com, a domain on the same Cloudflare account) to serve the site there; without it the site is on
// the Worker's workers.dev address.
import { defineConfig } from 'cf/config';

// Just the host name: forgive a pasted URL such as https://foreverfarmed.com/.
const domain = process.env.SITE_DOMAIN?.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();

export default defineConfig({
  worker: {
    name: 'foreverfarmed',
    compatibilityDate: '2026-12-20',
    ...(domain ? { domains: [domain] } : {}),
    // Page paths (/herbing/felwood, /item/8846, ...) have no file of their own: they get index.html, the app.
    assets: { notFoundHandling: 'single-page-application' },
  },
});
