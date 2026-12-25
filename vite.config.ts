// Bundles the page in src/web into dist/site. `npm run build` runs it after the compiler has checked the types.
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const config = defineConfig({
  root: path.resolve(import.meta.dirname, 'src/web'),
  // The site's data and its licenses. `npm run serve` serves them from here, and a deployment moves them into dist/site,
  // because they are too large to copy for every build.
  publicDir: path.resolve(import.meta.dirname, 'public'),
  plugins: [react()],
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/site'),
    emptyOutDir: true,
    copyPublicDir: false,
    target: 'es2023',
    chunkSizeWarningLimit: 700,
  },
});

export default config;
