import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/media.ts',
  // Each test drives a real window with real key presses, so they cannot share a screen.
  workers: 1,
  timeout: 40_000,
  expect: { timeout: 8000 },
  reporter: [['list']],
});
