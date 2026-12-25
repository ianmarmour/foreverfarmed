import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { useCategoryNames, useIcons, useMobs, usePulls } from '../providers/catalog.ts';
import { useFarms } from '../providers/farms.tsx';
import { useNames } from '../providers/language.tsx';
import { useMarket } from '../providers/market.tsx';
import { ItemPanel } from './item/item-panel.tsx';
import { MobPanel } from './mob/mob-panel.tsx';
import { type PanelView, readPanelView } from './panel-view.ts';
import { Panel } from './panel/panel.tsx';

/** A panel that the address asks for, at one entry of the browser's history. */
interface PanelVisit {
  readonly view: PanelView;
  /** The key of that entry. */
  readonly key: string;
  readonly backTo: string | null;
  /** How far the player had scrolled at this entry before, in pixels. */
  readonly scrollTop: number;
}

/** Props of {@link PanelContent}. */
interface PanelContentProps {
  readonly view: PanelView;
  readonly isRevisit: boolean;
}

/** The panel that the address asks for, and a way to remember how far it is scrolled. */
const usePanelVisit = () => {
  const { pathname, state: { __TSR_key: key = '', backTo = null } } = useRouterState({ select: ({ location }) => location });
  const [positions] = useState(() => new Map<string, number>());
  const visit = useMemo((): PanelVisit | null => {
    const view = readPanelView(pathname);
    return view && { view, key, backTo, scrollTop: positions.get(key) ?? 0 };
  }, [pathname, key, backTo, positions]);
  return { visit, rememberScroll: (scrolledKey: string, scrollTop: number) => positions.set(scrolledKey, scrollTop) };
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

const PanelContent = ({ view, isRevisit }: PanelContentProps) =>
  view.kind === 'mob' ? <MobPanel mobId={view.id} isRevisit={isRevisit} /> : <ItemPanel itemId={view.id} isRevisit={isRevisit} />;

/** The panel of the thing that the address names. It keeps the last one while it slides out. */
const PanelHost = () => {
  useSharedFiles();
  const { visit: current, rememberScroll } = usePanelVisit();
  const visit = useDeferredValue(current, null);
  const shown = useLast(visit);
  const navigate = useNavigate();
  const { history } = useRouter();
  const { view = null, key = '', backTo = null, scrollTop = 0 } = shown ?? {};
  return (
    <Panel
      isOpen={visit !== null}
      visit={key}
      scrollTop={scrollTop}
      onScroll={(top) => rememberScroll(key, top)}
      backTo={backTo}
      onBack={() => history.back()}
      onClose={() => void navigate({ to: '/grinding' })}
    >
      {view && <PanelContent view={view} isRevisit={scrollTop > 0} />}
    </Panel>
  );
};

export { PanelHost };
