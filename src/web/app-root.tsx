import { HeadlessMantineProvider } from '@mantine/core';
import { RouterProvider } from '@tanstack/react-router';
import { DungeonsProvider } from './providers/dungeons.tsx';
import { FarmsProvider } from './providers/farms.tsx';
import { LanguageProvider } from './providers/language.tsx';
import { MarketProvider } from './providers/market.tsx';
import { SettingsProvider } from './providers/settings.tsx';
import type { PageStorage } from './providers/storage.ts';
import { router } from './router.tsx';

/** Props of {@link AppRoot}. */
interface AppRootProps {
  readonly storage: PageStorage;
  readonly isBeta: boolean;
}

/** The page, with everything that its components share. */
const AppRoot = ({ storage, isBeta }: AppRootProps) => (
  <HeadlessMantineProvider>
    <SettingsProvider storage={storage} browserLanguage={navigator.language}>
      <LanguageProvider>
        <MarketProvider>
          <FarmsProvider>
            <DungeonsProvider>
              <RouterProvider router={router} context={{ storage, isBeta }} />
            </DungeonsProvider>
          </FarmsProvider>
        </MarketProvider>
      </LanguageProvider>
    </SettingsProvider>
  </HeadlessMantineProvider>
);

export { AppRoot };
