// Splits a data file into words. Nothing in it is run.

/** A comment, a text in brackets or quotes, a number, a name with dots, or a sign. */
const TOKEN = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|0x[0-9a-fA-F]+|\d+(?:\.\d+)?|[A-Za-z_][\w.]*|==|~=|<=|>=|\.\.\.?|\n|[^\s]/g;

/** One word of a file. */
interface Token {
  readonly text: string;
  /** The line where it starts, from 1. */
  readonly line: number;
}

const splitTokens = (text: string): readonly Token[] => {
  const tokens: Token[] = [];
  let line = 1;
  for (const [word] of text.matchAll(TOKEN)) {
    if (word !== '\n') tokens.push({ text: word, line });
    line += word.startsWith('--') || word.startsWith('[') || word === '\n' ? word.split('\n').length - 1 : 0;
  }
  return tokens;
};

const isComment = (word: string): boolean => word.startsWith('--');
/** Whether a word is a text in long brackets, such as `[[text]]`. */
const isLongText = (word: string): boolean => word.startsWith('[') && word.length > 1;
const isName = (word: string | null): word is string => word !== null && /^[A-Za-z_][\w.]*$/.test(word);
/** The number that a word stands for, or null. */
const parseNumber = (word: string): number | null => (/^\d/.test(word) ? Number(word) : null);

export { isComment, isLongText, isName, parseNumber, splitTokens };
export type { Token };
