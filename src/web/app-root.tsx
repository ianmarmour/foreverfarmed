import { HeadlessMantineProvider } from '@mantine/core';
import { RouterProvider } from '@tanstack/react-router';
import { FarmsProvider } from './providers/farms.tsx';
import { LanguageProvider } from './providers/language.tsx';
import { MarketProvider } from './providers/market.tsx';
import { SettingsProvider } from './providers/settings.tsx';
import type { PageStorage } from './providers/storage.ts';
import { router } from './router.tsx';

/** Props of {@link AppRoot}. */
interface AppRootProps {
  readonly storage: PageStorage;
}

/** The page, with everything that its components share. */
const AppRoot = ({ storage }: AppRootProps) => (
  <HeadlessMantineProvider>
    <SettingsProvider storage={storage} browserLanguage={navigator.language}>
      <LanguageProvider>
        <MarketProvider>
          <FarmsProvider>
            <RouterProvider router={router} />
          </FarmsProvider>
        </MarketProvider>
      </LanguageProvider>
    </SettingsProvider>
  </HeadlessMantineProvider>
);

export { AppRoot };
