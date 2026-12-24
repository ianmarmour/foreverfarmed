// Calculates the formulas inside spell texts, such as `max(10, 2 * 3)`.

/** A value and where the text after it starts. */
interface Parsed {
  readonly value: number;
  readonly next: number;
}

/** Reads one kind of expression from the tokens. */
type Parser = (tokens: readonly string[], position: number) => Parsed;

type Operation = (first: number, second: number) => number;

const TOKEN = /\$?(?:max|min|floor|ceil|abs|cond|gte?|lte?|eq)\(|\d*\.?\d+|\S/gi;

const FUNCTIONS: Readonly<Record<string, (first: number, second: number, third: number) => number>> = {
  max: (first, second) => Math.max(first, second),
  min: (first, second) => Math.min(first, second),
  floor: (value) => Math.floor(value),
  ceil: (value) => Math.ceil(value),
  abs: (value) => Math.abs(value),
  cond: (condition, whenTrue, whenFalse) => (condition ? whenTrue : whenFalse),
  gt: (first, second) => Number(first > second),
  gte: (first, second) => Number(first >= second),
  lt: (first, second) => Number(first < second),
  lte: (first, second) => Number(first <= second),
  eq: (first, second) => Number(first === second),
};

const PRODUCTS: Readonly<Record<string, Operation>> = { '*': (first, second) => first * second, '/': (first, second) => first / second };
const SUMS: Readonly<Record<string, Operation>> = { '+': (first, second) => first + second, '-': (first, second) => first - second };

/** Reads operands with one of these operators between them, from left to right. */
const parseChain = (tokens: readonly string[], position: number, parseOperand: Parser, operations: Readonly<Record<string, Operation>>): Parsed => {
  let result = parseOperand(tokens, position);
  for (;;) {
    const operation = operations[tokens[result.next] ?? ''];
    if (!operation) return result;
    const operand = parseOperand(tokens, result.next + 1);
    result = { value: operation(result.value, operand.value), next: operand.next };
  }
};

/** Skips the bracket that closes a group, if it is there. */
const skipBracket = (tokens: readonly string[], position: number): number => (tokens[position] === ')' ? position + 1 : position);

const parseCall = (tokens: readonly string[], position: number): Parsed => {
  const name = tokens[position]?.replace(/[$(]/g, '').toLowerCase() ?? '';
  const values: number[] = [];
  let next = position;
  do {
    const parsed = parseSum(tokens, next + 1);
    values.push(parsed.value);
    next = parsed.next;
  } while (tokens[next] === ',');
  const [first = 0, second = 0, third = 0] = values;
  return { value: FUNCTIONS[name]?.(first, second, third) ?? Number.NaN, next: skipBracket(tokens, next) };
};

const parseAtom: Parser = (tokens, position) => {
  const token = tokens[position] ?? '';
  if (token === '-' || token === '+') {
    const { value, next } = parseAtom(tokens, position + 1);
    return { value: token === '-' ? -value : value, next };
  }
  if (token === '(') {
    const { value, next } = parseSum(tokens, position + 1);
    return { value, next: skipBracket(tokens, next) };
  }
  if (token.endsWith('(')) return parseCall(tokens, position);
  return { value: /\d$/.test(token) ? Number(token) : Number.NaN, next: position + 1 };
};

const parseProduct: Parser = (tokens, position) => parseChain(tokens, position, parseAtom, PRODUCTS);

const parseSum: Parser = (tokens, position) => parseChain(tokens, position, parseProduct, SUMS);

/** The value of a formula, or NaN when it has something unknown in it. */
const calculateFormula = (formula: string): number => parseSum(formula.replace(/\s+/g, '').match(TOKEN) ?? [], 0).value;

export { calculateFormula };
