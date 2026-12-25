import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { PROFESSIONS } from '../gathering/words.ts';
import { useCategoryNames, useIcons, useMobs, usePulls } from '../providers/catalog.ts';
import { useFarms } from '../providers/farms.tsx';
import { useNames } from '../providers/language.tsx';
import { useMarket } from '../providers/market.tsx';
import { DungeonPanel } from './dungeon/dungeon-panel.tsx';
import { ItemPanel } from './item/item-panel.tsx';
import { LoopPanel } from './loop/loop-panel.tsx';
import { MobPanel } from './mob/mob-panel.tsx';
import { type PanelView, readPanelView } from './panel-view.ts';
import { Panel } from './panel/panel.tsx';
import { FIRST_NOTES, type PanelNotes, type PanelVisit, PanelVisitContext } from './visit.ts';

/** A panel that the address asks for. */
interface AddressedPanel {
  readonly view: PanelView;
  readonly visit: PanelVisit;
  /** The key of the entry in the browser's history. */
  readonly key: string;
  readonly backTo: string | null;
}

/** Props of {@link PanelContent}. */
interface PanelContentProps {
  readonly view: PanelView;
}

/** The panel that the address asks for. Every entry of the history keeps its own notes. */
const useAddressedPanel = (): AddressedPanel | null => {
  const { pathname, state: { __TSR_key: key = '', backTo = null } } = useRouterState({ select: ({ location }) => location });
  const [memory] = useState(() => new Map<string, PanelNotes>());
  return useMemo(() => {
    const view = readPanelView(pathname);
    if (!view) return null;
    const visit = {
      tab: view.tab,
      isRevisit: memory.has(key),
      notes: memory.get(key) ?? FIRST_NOTES,
      takeNote: (change: (notes: PanelNotes) => PanelNotes) => { memory.set(key, change(memory.get(key) ?? FIRST_NOTES)); },
    };
    return { view, visit, key, backTo };
  }, [pathname, key, backTo, memory]);
};

/** Waits for the files that every panel shows something of, so that none opens empty. */
const useSharedFiles = (): void => {
  useFarms();
  useMobs();
  usePulls();
  useMarket();
  useNames();
  useIcons();
  useCategoryNames();
};

/** The last value that wasn't null. */
const useLast = <Value,>(value: Value | null): Value | null => {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
};

const PanelContent = ({ view }: PanelContentProps) => {
  if (view.kind === 'dungeon') return <DungeonPanel name={view.name} />;
  if (view.kind === 'loop') return <LoopPanel profession={PROFESSIONS[view.tab]} name={view.name} />;
  return view.kind === 'mob' ? <MobPanel mobId={view.id} /> : <ItemPanel itemId={view.id} />;
};

/** The panel of the thing that the address names. It keeps the last one while it slides out. */
const PanelHost = () => {
  useSharedFiles();
  const addressed = useDeferredValue(useAddressedPanel(), null);
  const shown = useLast(addressed);
  const navigate = useNavigate();
  const { history } = useRouter();
  const { view = null, visit = null, key = '', backTo = null } = shown ?? {};
  return (
    <PanelVisitContext value={visit}>
      <Panel
        isOpen={addressed !== null}
        visit={key}
        scrollTop={visit?.notes.scrollTop ?? 0}
        onScroll={(scrollTop) => visit?.takeNote((notes) => ({ ...notes, scrollTop }))}
        isWide={view?.kind === 'dungeon'}
        backTo={backTo}
        onBack={() => history.back()}
        onClose={() => void navigate({ to: '/$tab', params: { tab: view?.tab ?? 'grinding' } })}
      >
        {view && <PanelContent view={view} />}
      </Panel>
    </PanelVisitContext>
  );
};

export { PanelHost };
