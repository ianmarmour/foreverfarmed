import { useSuspenseQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useCallback, useDeferredValue, useMemo, useState } from 'react';
import type { GatherSettings } from '../../domain/loop.ts';
import type { Profession } from '../../schema/gathering.ts';
import { type GatheringLoops, createLoopsQuery } from '../gathering/loops.ts';
import { useFilledContext } from './context.ts';
import { useShownHouse } from './market.tsx';
import { GATHERING_KEYS, type GatherChoice, readGatherChoice, writeGatherChoice } from './saved-gathering.ts';
import { useSettings } from './settings.tsx';
import type { PageStorage } from './storage.ts';

/** How the player gathers in each profession. */
type GatherChoices = Readonly<Record<Profession, GatherChoice>>;

/** What the loops depend on, in both professions. */
interface LoopChoice extends Pick<GatherSettings, 'damagePerSecond' | 'layerSwaps'> {
  readonly choices: GatherChoices;
}

/** The gathering settings, and how to change them. */
interface GatheringControl {
  readonly choices: GatherChoices;
  /** Changes some of a profession's settings, and remembers them for the next visit. */
  readonly changeChoice: (profession: Profession, change: Partial<GatherChoice>) => void;
  /** The settings behind the loops that the page shows. After a change, the old ones stay until the new loops are here. */
  readonly shown: LoopChoice;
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

const useLoopChoice = (choices: GatherChoices): LoopChoice => {
  const { damagePerSecond, layerSwaps } = useSettings().settings;
  return useMemo(() => ({ choices, damagePerSecond, layerSwaps }), [choices, damagePerSecond, layerSwaps]);
};

/** Shares how the player gathers. */
const GatheringProvider = ({ storage, children }: GatheringProviderProps) => {
  const [choices, setChoices] = useState(() => readChoices(storage));
  const changeChoice = useCallback((profession: Profession, change: Partial<GatherChoice>) => {
    const changed = { ...choices[profession], ...change };
    storage.setItem(GATHERING_KEYS[profession], writeGatherChoice(changed));
    setChoices({ ...choices, [profession]: changed });
  }, [choices, storage]);
  const shown = useDeferredValue(useLoopChoice(choices));
  const control = useMemo(() => ({ choices, changeChoice, shown }), [choices, changeChoice, shown]);
  return <GatheringContext value={control}>{children}</GatheringContext>;
};

const useGathering = (): GatheringControl => useFilledContext(GatheringContext, 'GatheringProvider');
/** The best loop of every zone for a profession. */
const useLoops = (profession: Profession): GatheringLoops => {
  const { houseKey } = useShownHouse();
  const { shown: { choices: { [profession]: choice }, ...others } } = useGathering();
  return useSuspenseQuery(createLoopsQuery(houseKey, { profession, ...choice, ...others })).data;
};

export { GatheringProvider, useGathering, useLoops };
