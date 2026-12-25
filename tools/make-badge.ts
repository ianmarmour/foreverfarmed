// Draws the badge with the test coverage: node tools/make-badge.ts <percent> <file>
import fs from 'node:fs';

/** The badge is green from the first percentage on, and yellow from the second. */
const GOOD = 80;
const FAIR = 60;
const HEIGHT = 20;
/** Wide enough for the word, and for `100%`. */
const LABEL_WIDTH = 62;
const VALUE_WIDTH = 38;

const pickColor = (percent: number): string => {
  if (percent >= GOOD) return '#3c873a';
  return percent >= FAIR ? '#a37a10' : '#b5403a';
};

const drawBadge = (percent: number): string => {
  const value = `${Math.floor(percent)}%`;
  const width = LABEL_WIDTH + VALUE_WIDTH;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" role="img" aria-label="coverage: ${value}">
  <title>coverage: ${value}</title>
  <clipPath id="corners"><rect width="${width}" height="${HEIGHT}" rx="3"/></clipPath>
  <g clip-path="url(#corners)">
    <rect width="${LABEL_WIDTH}" height="${HEIGHT}" fill="#555"/>
    <rect x="${LABEL_WIDTH}" width="${VALUE_WIDTH}" height="${HEIGHT}" fill="${pickColor(percent)}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana, Geneva, DejaVu Sans, sans-serif" font-size="11">
    <text x="${LABEL_WIDTH / 2}" y="14">coverage</text>
    <text x="${LABEL_WIDTH + VALUE_WIDTH / 2}" y="14">${value}</text>
  </g>
</svg>
`;
};

const [percent, file] = process.argv.slice(2);
if (!percent || !file || !Number.isFinite(Number(percent))) throw new Error('Usage: node tools/make-badge.ts <percent> <file>');
fs.writeFileSync(file, drawBadge(Number(percent)));
