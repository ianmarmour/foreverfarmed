// Where the site is.

/** The name of the Cloudflare Worker that serves the site. */
const WORKER = 'foreverfarmed';

/** Reads the domain of the site, such as `foreverfarmed.com`. A web address will do as well. */
const readDomain = (text = ''): string | null => text.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase() || null;

export { WORKER, readDomain };
