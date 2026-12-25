/** Text as searches compare it: lowercase and without accents. */
const simplifyText = (text: string): string => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** A name as it stands in an address, such as `blasted-lands`. */
const createSlug = (name: string): string =>
  simplifyText(name)
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export { createSlug, simplifyText };
