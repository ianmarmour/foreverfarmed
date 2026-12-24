/** Rounds a number to some decimals. */
const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** Rounds a number to its first three digits, as the smallest drop rates have many zeros after the point. */
const roundDigits = (value: number): number => Number(value.toPrecision(3));

export { roundDigits, roundTo };
