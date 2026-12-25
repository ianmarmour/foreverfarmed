// Reads tables from the SQL file of the CMaNGOS database, without a database server.
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { z } from 'zod';

type SqlValue = string | number | null;

/** The wanted columns of a row, by their names. */
type SqlRow = Readonly<Record<string, SqlValue>>;

/** A table to read, and how its rows become objects. */
interface DumpTable<Row> {
  readonly name: string;
  readonly columns: readonly string[];
  readonly read: (row: SqlRow) => Row;
}

/** The tables that were read. */
interface Dump {
  readonly getRows: <Row>(table: DumpTable<Row>) => readonly Row[];
}

/** A bracket, a text in quotes, or a plain value. */
const TOKEN = /[()]|'((?:[^'\\]+|\\.|'')*)'|([^(),;\s']+)/gs;
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
  ['0', '\0'],
]);

const createDumpTable = <Shape extends z.ZodRawShape, Row>(name: string, shape: Shape, convert: (stored: z.output<z.ZodObject<Shape>>) => Row): DumpTable<Row> => {
  const schema = z.object(shape);
  return { name, columns: Object.keys(shape), read: (row) => convert(schema.parse(row)) };
};

const readText = (quoted: string): string => quoted.replace(/\\(.)|''/gs, (_, escaped?: string) => (escaped === undefined ? "'" : (ESCAPES.get(escaped) ?? escaped)));

/** Reads the values of `(1,'a',NULL),(2,'b',3);`, and keeps the wanted columns of each row. */
const readRows = (text: string, columns: readonly string[], wanted: readonly string[]): readonly SqlRow[] => {
  const kept = wanted.map((column) => {
    const index = columns.indexOf(column);
    if (index < 0) throw new Error(`There is no column ${column}.`);
    return { column, index };
  });
  const rows: SqlRow[] = [];
  let values: SqlValue[] = [];
  for (const [token, quoted, plain] of text.matchAll(TOKEN)) {
    if (token === '(') values = [];
    else if (token === ')') rows.push(Object.fromEntries(kept.map(({ column, index }) => [column, values[index] ?? null])));
    else if (plain === undefined) values.push(readText(quoted ?? ''));
    else values.push(plain === 'NULL' ? null : Number(plain));
  }
  return rows;
};

const readDump = async (file: string, tables: readonly Pick<DumpTable<unknown>, 'name' | 'columns'>[]): Promise<Dump> => {
  const rowsOf = new Map<string, SqlRow[]>(tables.map(({ name }) => [name, []]));
  const input = fs.createReadStream(file).pipe(zlib.createGunzip());
  let columns: string[] = [];
  // A table's columns come before its rows, one on a line.
  for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
    const [, column] = /^ {2}`(\w+)`/.exec(line) ?? [];
    if (line.startsWith('CREATE TABLE')) columns = [];
    else if (column) columns.push(column);
    const [start, name] = /^INSERT INTO `(\w+)` VALUES /.exec(line) ?? [];
    const table = tables.find((entry) => entry.name === name);
    if (start && table) for (const row of readRows(line.slice(start.length), columns, table.columns)) rowsOf.get(table.name)?.push(row);
  }
  return {
    getRows: ({ name, read }) => {
      const rows = rowsOf.get(name);
      if (!rows) throw new Error(`The table ${name} was not read.`);
      return rows.map(read);
    },
  };
};

export { createDumpTable, readDump };
export type { Dump, DumpTable, SqlRow };
