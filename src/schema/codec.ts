// The building blocks of the data file schemas. A file stores rows as compact tuples, and the code sees objects with named
// fields. A codec turns one into the other and back, so that the page and the pipeline share one definition.
import { z } from 'zod';

/** A yes-or-no property that a row stores as one bit of a number: its value and its bit. */
type PackedFlag = readonly [isOn: boolean, bit: number];

const hasBit = (stored: number, bit: number): boolean => (stored & bit) !== 0;

const packBits = (flags: readonly PackedFlag[]): number => flags.reduce((stored, [isOn, bit]) => (isOn ? stored | bit : stored), 0);

/** An object keyed by numeric ID in the file, and a map in the code. */
const createTable = <Row, Stored>(row: z.ZodType<Row, Stored>) =>
  z.codec(z.record(z.string(), row), z.custom<ReadonlyMap<number, Row>>(), {
    decode: (rows): ReadonlyMap<number, Row> => new Map(Object.entries(rows).map(([id, value]) => [Number(id), value])),
    encode: (rows): Record<string, Row> => Object.fromEntries(rows),
  });

/** A short code in the file, and a word in the code: `words` holds the word of each code. */
const createWord = <const Code extends string | number, const Word extends string>(words: readonly (readonly [Code, Word])[]) => {
  const wordOf = new Map<string | number, Word>(words);
  const codeOf = new Map<string, Code>(words.map(([code, word]) => [word, code]));
  return z.codec(z.custom<Code>((code) => (typeof code === 'string' || typeof code === 'number') && wordOf.has(code)), z.custom<Word>(), {
    decode: (code): Word => wordOf.get(code) ?? z.NEVER,
    encode: (word): Code => codeOf.get(word) ?? z.NEVER,
  });
};

export { createTable, createWord, hasBit, packBits };
