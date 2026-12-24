// Saves tables of the game client where the loot step would, for tests.
import fs from 'node:fs';
import path from 'node:path';
import { LOCALES } from '../sources/languages.ts';
import type { PipelineContext } from '../step.ts';

const NAMES = ['Item', 'AreaTable', 'Map', 'UiMap', 'Lock', 'FactionTemplate', 'ItemAppearance', 'ItemModifiedAppearance', 'ItemSparse', ...[...LOCALES.values()].map((locale) => `ItemSparse.${locale}`)];

/** Saves every table of a version of the game, and returns that version. A table without contents is empty. */
const saveClientTables = ({ stateFolder }: PipelineContext, contents: Readonly<Record<string, string>>, build = '1.60.1.9'): string => {
  const folder = path.join(stateFolder, 'src/wago', build);
  fs.mkdirSync(folder, { recursive: true });
  for (const name of NAMES) fs.writeFileSync(path.join(folder, `${name}.csv`), contents[name] ?? 'ID');
  fs.writeFileSync(path.join(folder, 'complete.json'), JSON.stringify({ hotfixes: true, at: 1 }));
  return build;
};

export { saveClientTables };
