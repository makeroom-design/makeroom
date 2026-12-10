import { defineConfig } from 'vitest/config'

// The test that launches the real desktop app. Kept out of `pnpm test` because it opens a window.
export default defineConfig({
  test: {
    include: ['apps/desktop/e2e/**/*.test.ts'],
    testTimeout: 40_000,
    hookTimeout: 40_000,
    fileParallelism: false,
  },
})
