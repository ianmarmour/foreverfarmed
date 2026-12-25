import { type ReactNode, createContext, use, useCallback, useDeferredValue, useMemo, useState } from 'react';
import type { Profession } from '../../schema/gathering.ts';
import { loadOnce } from '../files/load.ts';
import { type GatheringLoops, calculateLoops } from '../gathering/loops.ts';
import { useFilledContext } from './context.ts';
import { useMarketLoad } from './market.tsx';
import { GATHERING_KEYS, type GatherChoice, readGatherChoice, writeGatherChoice } from './saved-gathering.ts';
import { useSettings } from './settings.tsx';
import type { PageStorage } from './storage.ts';

/** How the player gathers in each profession. */
type GatherChoices = Readonly<Record<Profession, GatherChoice>>;

/** The gathering settings, how to change them, and what they lead to. */
interface GatheringControl {
  readonly choices: GatherChoices;
  /** Changes some of a profession's settings, and remembers them for the next visit. */
  readonly changeChoice: (profession: Profession, change: Partial<GatherChoice>) => void;
  /** Works out a profession's loops the first time that they are asked for. */
  readonly load: (profession: Profession) => Promise<GatheringLoops>;
}

/** Props of {@link GatheringProvider}. */
interface GatheringProviderProps {
  readonly storage: PageStorage;
  readonly children: ReactNode;
}

const GatheringContext = createContext<GatheringControl | null>(null);

const readChoices = (storage: PageStorage): GatherChoices => {
  const read = (profession: Profession): GatherChoice => readGatherChoice(storage.getItem(GATHERING_KEYS[profession]), profession);
  return { herbalism: read('herbalism'), mining: read('mining') };
};

/** Works out the loops again when a setting or the prices change. Until they are here, the last ones stay. */
const useLoopLoad = (choices: GatherChoices): GatheringControl['load'] => {
  const market = useMarketLoad();
  const { damagePerSecond, layerSwaps } = useSettings().settings;
  const shared = useDeferredValue(useMemo(() => ({ choices, damagePerSecond, layerSwaps }), [choices, damagePerSecond, layerSwaps]));
  return useMemo(() => loadOnce((profession: Profession) => {
    const { choices: { [profession]: choice }, ...others } = shared;
    return calculateLoops(market, { profession, ...choice, ...others });
  }), [market, shared]);
};

/** Shares how the player gathers, and the loops that are best for it. */
const GatheringProvider = ({ storage, children }: GatheringProviderProps) => {
  const [choices, setChoices] = useState(() => readChoices(storage));
  const changeChoice = useCallback((profession: Profession, change: Partial<GatherChoice>) => {
    const changed = { ...choices[profession], ...change };
    storage.setItem(GATHERING_KEYS[profession], writeGatherChoice(changed));
    setChoices({ ...choices, [profession]: changed });
  }, [choices, storage]);
  const load = useLoopLoad(choices);
  const control = useMemo(() => ({ choices, changeChoice, load }), [choices, changeChoice, load]);
  return <GatheringContext value={control}>{children}</GatheringContext>;
};

const useGathering = (): GatheringControl => useFilledContext(GatheringContext, 'GatheringProvider');
/** The best loop of every zone for a profession. */
const useLoops = (profession: Profession): GatheringLoops => use(useGathering().load(profession));

export { GatheringProvider, useGathering, useLoops };
