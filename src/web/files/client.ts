import { QueryClient } from '@tanstack/react-query';

/**
 * Creates the cache of what the page loads and works out. An answer stays right until the page is reloaded, so nothing goes out
 * of date by itself.
 */
const createQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        // Most queries only work something out, and a second try gives the same. Those of files set their own.
        retry: false,
        // The answers are maps, which the library can't compare.
        structuralSharing: false,
        // What is already here can be worked with offline.
        networkMode: 'offlineFirst',
      },
    },
  });

export { createQueryClient };
