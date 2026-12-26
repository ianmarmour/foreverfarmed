import { HeadlessMantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { DungeonsProvider } from './providers/dungeons.tsx';
import { FarmsProvider } from './providers/farms.tsx';
import { GatheringProvider } from './providers/gathering.tsx';
import { LanguageProvider } from './providers/language.tsx';
import { MarketProvider } from './providers/market.tsx';
import { SettingsProvider } from './providers/settings.tsx';
import type { PageStorage } from './providers/storage.ts';
import { router } from './router.tsx';

/** Props of {@link AppRoot}. */
interface AppRootProps {
  readonly client: QueryClient;
  readonly storage: PageStorage;
  readonly isBeta: boolean;
}

/** The page, with everything that its components share. */
const AppRoot = ({ client, storage, isBeta }: AppRootProps) => (
  <HeadlessMantineProvider>
    <QueryClientProvider client={client}>
      <SettingsProvider storage={storage} browserLanguage={navigator.language}>
        <LanguageProvider>
          <MarketProvider>
            <FarmsProvider>
              <DungeonsProvider>
                <GatheringProvider storage={storage}>
                  <RouterProvider router={router} context={{ storage, isBeta }} />
                </GatheringProvider>
              </DungeonsProvider>
            </FarmsProvider>
          </MarketProvider>
        </LanguageProvider>
      </SettingsProvider>
    </QueryClientProvider>
  </HeadlessMantineProvider>
);

export { AppRoot };
