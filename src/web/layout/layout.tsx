import { CatchBoundary, Outlet } from '@tanstack/react-router';
import { Suspense } from 'react';
import { PanelHost } from '../panels/panel-host.tsx';
import { SharedDataProvider } from '../providers/shared-data.tsx';
import { Footer } from './footer/footer.tsx';
import { Header } from './header/header.tsx';
import { Nothing, Problem, getResetKey } from './problem/problem.tsx';
import { LoadingStatus, MissingStatus, Status } from './status/status.tsx';

/** What is around every tab. */
const Layout = () => (
  <>
    <Header />
    <CatchBoundary getResetKey={getResetKey} errorComponent={MissingStatus}>
      <Suspense fallback={<LoadingStatus />}><Status /></Suspense>
    </CatchBoundary>
    <main>
      <CatchBoundary getResetKey={getResetKey} errorComponent={Problem}><Outlet /></CatchBoundary>
      <CatchBoundary getResetKey={getResetKey} errorComponent={Nothing}>
        <Suspense><SharedDataProvider><PanelHost /></SharedDataProvider></Suspense>
      </CatchBoundary>
    </main>
    <Footer />
  </>
);

export { Layout };
