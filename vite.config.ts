// Bundles the page in src/web into dist/site. `npm run build` runs it after the compiler has checked the types.
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const config = defineConfig({
  root: path.resolve(import.meta.dirname, 'src/web'),
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/site'),
    emptyOutDir: true,
    target: 'es2023',
    chunkSizeWarningLimit: 700,
  },
});

export default config;
