import { useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { type Tab, isTab } from '../tabs.ts';
import { DungeonsPage } from './dungeons/dungeons-page.tsx';
import { GatheringPage } from './gathering/gathering-page.tsx';
import { GrindingPage } from './grinding/grinding-page.tsx';

/** What each tab shows. The keys keep the search of one gathering tab out of the other. */
const PAGES: Readonly<Record<Tab, ReactNode>> = {
  grinding: <GrindingPage />,
  dungeons: <DungeonsPage />,
  herbing: <GatheringPage key="herbing" profession="herbalism" />,
  mining: <GatheringPage key="mining" profession="mining" />,
};

/** The board of the tab that the address names. */
const TabPage = () => {
  const { tab = '' } = useParams({ strict: false });
  return isTab(tab) ? PAGES[tab] : null;
};

export { TabPage };
