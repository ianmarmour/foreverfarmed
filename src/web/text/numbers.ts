/** Made once: `toLocaleString` makes a new one for every number, which takes far longer. */
const THOUSANDS = new Intl.NumberFormat('en-US');

const formatCount = (count: number): string => THOUSANDS.format(Math.round(count));

/** Kills or gathers an hour, with more digits the fewer they are. */
const formatRate = (rate: number): string => {
  if (rate >= 10) return formatCount(rate);
  if (rate >= 1) return rate.toFixed(1);
  return rate > 0 ? String(Number(rate.toPrecision(1))) : '0';
};

/** A chance in percent, with more digits the smaller it is. */
const formatChance = (chance: number): string => {
  if (chance >= 10) return `${Math.round(chance)}%`;
  if (chance >= 1) return `${chance.toFixed(1)}%`;
  if (chance >= 0.1) return `${chance.toFixed(2)}%`;
  return chance > 0 ? `${Number(chance.toPrecision(2))}%` : '?';
};

export { formatChance, formatCount, formatRate };
