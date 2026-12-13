import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/tests/**/*.integration.test.js'],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
