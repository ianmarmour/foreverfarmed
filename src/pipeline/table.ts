// Reads the tables of the game client, which wago.tools gives as comma-separated text.

/** A row of a table: the text of each column. */
type Row = Readonly<Record<string, string>>;

/** One field and what ends it. A field with a comma or a line break stands in quotes. */
const FIELD = /(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r\n|\r|\n|$)/gy;

/** Reads every row, with all of its columns or only the ones in `wanted`. */
const parseTable = (text: string, wanted?: readonly string[]): readonly Row[] => {
  const lines: string[][] = [[]];
  for (const [field, quoted, plain, end] of text.matchAll(FIELD)) {
    if (field === '') break;
    lines.at(-1)?.push(quoted === undefined ? (plain ?? '') : quoted.replaceAll('""', '"'));
    if (end !== ',') lines.push([]);
  }
  const [columns = [], ...rows] = lines;
  const kept = [...columns.entries()].filter(([, column]) => wanted?.includes(column) ?? true);
  return rows.filter((row) => row.length > 1).map((row) => Object.fromEntries(kept.map(([index, column]) => [column, row[index] ?? ''])));
};

/** The rows of several tables, by the table's name. */
type Tables<Name extends string> = ReadonlyMap<Name, readonly Row[]>;

const getRows = <Name extends string>(tables: Tables<Name>, name: Name): readonly Row[] => {
  const rows = tables.get(name);
  if (!rows) throw new Error(`The table ${name} was not read.`);
  return rows;
};

/** The number in a column, or 0 when the row or the column doesn't exist. */
const readNumber = (row: Row | undefined, column: string): number => Number(row?.[column] ?? 0) || 0;

/** The rows by the number in a column. The last one wins when several have the same. */
const indexRows = (rows: readonly Row[], column: string): ReadonlyMap<number, Row> => new Map(rows.map((row) => [readNumber(row, column), row]));

const groupRows = (rows: readonly Row[], column: string): ReadonlyMap<number, readonly Row[]> => Map.groupBy(rows, (row) => readNumber(row, column));

export { getRows, groupRows, indexRows, parseTable, readNumber };
export type { Row, Tables };
