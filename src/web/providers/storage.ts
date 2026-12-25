/** Where the page keeps what it remembers between visits. */
type PageStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A storage that forgets everything when the page closes. */
const createMemoryStorage = (): PageStorage => {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: (key) => { entries.delete(key); },
  };
};

/** The browser's own storage. Reading it throws when the player has blocked cookies, and then the page only remembers until it closes. */
const openStorage = (): PageStorage => {
  try {
    return window.localStorage;
  } catch {
    return createMemoryStorage();
  }
};

export { createMemoryStorage, openStorage };
export type { PageStorage };
