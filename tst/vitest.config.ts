import { defineConfig } from 'vitest/config';

const config = defineConfig({
  test: {
    root: import.meta.dirname,
    include: ['**/*.test.ts'],
    maxConcurrency: 4,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: ['default', ['junit', { outputFile: '../coverage/integ.xml' }]],
  },
});

export default config;
