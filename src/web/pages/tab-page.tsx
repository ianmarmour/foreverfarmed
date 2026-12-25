import { useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { type Tab, isTab } from '../tabs.ts';
import { GrindingPage } from './grinding/grinding-page.tsx';

/** What each tab shows. Only Grinding has moved to this page yet. */
const PAGES: Readonly<Record<Tab, ReactNode>> = {
  grinding: <GrindingPage />,
  dungeons: null,
  herbing: null,
  mining: null,
};

/** The board of the tab that the address names. */
const TabPage = () => {
  const { tab = '' } = useParams({ strict: false });
  return isTab(tab) ? PAGES[tab] : null;
};

export { TabPage };
