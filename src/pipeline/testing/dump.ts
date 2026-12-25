// A made-up 1.12 database, for tests.
import type { Dump, SqlRow } from '../classic/dump.ts';
import { TABLES } from '../classic/tables.ts';

/** The rows of some tables. Columns that a test doesn't care about are left out. */
type TestRows = Readonly<Partial<Record<keyof typeof TABLES, readonly SqlRow[]>>>;

const createTestDump = (tables: TestRows): Dump => {
  const rowsOf = new Map<string, readonly SqlRow[]>(Object.entries(tables).map(([key, rows]) => [Object.entries(TABLES).find(([name]) => name === key)?.[1].name ?? '', rows]));
  return {
    getRows: ({ name, columns, read }) => {
      const blank = Object.fromEntries(columns.map((column) => [column, column === 'name' ? '' : 0]));
      return (rowsOf.get(name) ?? []).map((row) => read({ ...blank, ...row }));
    },
  };
};

export { createTestDump };
