import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';

const RETRIES = 2;
/** Milliseconds between two tries. */
const RETRY_DELAY = 500;

/** Downloads a file of the site's data and checks that it is what the page expects. */
const loadFile = async <Content>(path: string, schema: z.ZodType<Content>): Promise<Content> => {
  const response = await fetch(`/data/${path}`);
  if (!response.ok) throw new Error(`Couldn't load ${path} (error ${response.status}).`);
  const { data, error } = schema.safeParse(await response.json());
  if (error) throw new Error(`Couldn't read ${path}.`, { cause: error });
  return data;
};

/** Creates the query for a file of the site's data. Files stay in the cache, because nearly everything is worked out from them. */
const createFileQuery = <Content>(path: string, schema: z.ZodType<Content>) =>
  queryOptions({ queryKey: ['file', path], queryFn: () => loadFile(path, schema), gcTime: Infinity, retry: RETRIES, retryDelay: RETRY_DELAY });

export { createFileQuery, loadFile };
