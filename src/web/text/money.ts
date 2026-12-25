import { formatCount } from './numbers.ts';

/** An amount of one of the game's three coins. */
interface CoinAmount {
  readonly coin: 'gold' | 'silver' | 'copper';
  readonly text: string;
}

const COPPER_PER_SILVER = 100;
const COPPER_PER_GOLD = 10_000;
/** From this much gold on, silver no longer matters. */
const LARGE_GOLD = 100;
/** From this much gold on, only the gold is shown. */
const HUGE_GOLD = 1000;

const splitCopper = (copper: number) => ({
  gold: Math.floor(copper / COPPER_PER_GOLD),
  silver: Math.floor((copper % COPPER_PER_GOLD) / COPPER_PER_SILVER),
  copper: copper % COPPER_PER_SILVER,
});

const padAfter = (isFirst: boolean, amount: number): string => (isFirst ? String(amount) : String(amount).padStart(2, '0'));

/** The coins that show an amount of copper: at most two kinds, and only gold when `isGoldOnly` and there is any. */
const listCoins = (amount: number, isGoldOnly = false): readonly CoinAmount[] => {
  const { gold, silver, copper } = splitCopper(Math.round(amount));
  if ((isGoldOnly && gold >= 1) || gold >= HUGE_GOLD) return [{ coin: 'gold', text: formatCount(gold) }];
  const showsSilver = silver > 0 || (gold > 0 && gold < LARGE_GOLD);
  const showsCopper = gold === 0 && (copper > 0 || silver === 0);
  return [
    ...(gold > 0 ? [{ coin: 'gold', text: String(gold) } as const] : []),
    ...(showsSilver ? [{ coin: 'silver', text: padAfter(gold === 0, silver) } as const] : []),
    ...(showsCopper ? [{ coin: 'copper', text: padAfter(silver === 0, copper) } as const] : []),
  ];
};

/** An amount of copper in words, such as `7g 49s`. */
const formatMoney = (amount: number | null): string => {
  if (amount === null) return '—';
  const { gold, silver, copper } = splitCopper(amount);
  if (gold > 0) return `${formatCount(gold)}g ${silver}s`;
  return silver > 0 ? `${silver}s ${Math.round(copper)}c` : `${Math.round(copper)}c`;
};

export { formatMoney, listCoins };
export type { CoinAmount };
