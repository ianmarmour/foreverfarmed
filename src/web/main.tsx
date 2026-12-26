// Starts the page.
// This comes first, because it makes the schemas that are defined after it check the large files twice as fast.
import 'zod/compile';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './app-root.tsx';
import { createQueryClient } from './files/client.ts';
import { iconsQuery } from './files/data.ts';
import './global.css';
import { followAddress, readBeta, readOldHash } from './links.ts';
import { openStorage } from './providers/storage.ts';

const storage = openStorage();
const { href, origin } = window.location;
const address = followAddress(new URL(href), storage);
if (origin + address !== href) window.history.replaceState(null, '', address);

// An old link followed from the open page changes the auction house, so the page starts over with it.
window.addEventListener('hashchange', () => {
  if (readOldHash(window.location.hash)) window.location.reload();
});

const container = document.querySelector('#root');
if (!container) throw new Error('The page has no #root to start in.');
// The rows need the icons only once they show, but by then they should be here.
const client = createQueryClient();
client.query(iconsQuery).catch(() => null);
createRoot(container).render(<AppRoot client={client} storage={storage} isBeta={readBeta(storage)} />);
