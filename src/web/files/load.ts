import type { z } from 'zod';

/** Makes a loader remember what it loads, so that every caller of a key gets the same promise. */
const loadOnce = <Content, Key = void>(load: (key: Key) => Promise<Content>): ((key: Key) => Promise<Content>) => {
  const loads = new Map<Key, Promise<Content>>();
  return (key) => {
    const content = loads.get(key) ?? load(key);
    loads.set(key, content);
    return content;
  };
};

/** Downloads a file of the site's data and checks that it is what the page expects. */
const loadFile = async <Content>(path: string, schema: z.ZodType<Content>): Promise<Content> => {
  const response = await fetch(`/data/${path}`);
  if (!response.ok) throw new Error(`Couldn't load ${path} (error ${response.status}).`);
  const { data, error } = schema.safeParse(await response.json());
  if (error) throw new Error(`Couldn't read ${path}.`, { cause: error });
  return data;
};

export { loadFile, loadOnce };
