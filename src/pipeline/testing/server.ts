// A stand-in for the servers and the folders of the pipeline, for tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, vi } from 'vitest';
import type { PipelineContext } from '../step.ts';

/** What the tests can look at and change. */
interface TestPipeline extends PipelineContext {
  /** The body that each address answers with. Any other address answers with HTTP 404. */
  readonly pages: Map<string, string>;
  /** The addresses that were asked, in order. */
  readonly requests: string[];
  readonly messages: string[];
}

/** Gives every test of a file its own folders and an empty server, and removes them after it. Call it once per file. */
const useTestPipeline = (): TestPipeline => {
  const root = path.join(os.tmpdir(), `pipeline-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const pages = new Map<string, string>();
  const requests: string[] = [];
  const messages: string[] = [];
  beforeEach(() => {
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = input instanceof Request ? input.url : String(input);
      requests.push(url);
      const body = pages.get(url);
      if (body === undefined) return Promise.resolve(new Response('', { status: 404 }));
      const etag = `"${body.length}"`;
      const isSame = new Headers(init?.headers).get('If-None-Match') === etag;
      return Promise.resolve(isSame ? new Response(null, { status: 304 }) : new Response(body, { headers: { etag } }));
    });
    fs.mkdirSync(root, { recursive: true });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    pages.clear();
    requests.length = 0;
    messages.length = 0;
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { dataFolder: path.join(root, 'data'), stateFolder: path.join(root, 'state'), log: (message) => messages.push(message), pages, requests, messages };
};

export { useTestPipeline };
export type { TestPipeline };
