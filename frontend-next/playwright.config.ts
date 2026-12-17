import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  // A retry hides a flake: only CI retries.
  retries: process.env.CI ? 2 : 0,
  workers: 4,
  // run.sh gives every run its own output folder, so two runs at once do not clobber each other.
  outputDir: process.env.LIF_E2E_OUT,
  use: {
    trace: 'on-first-retry'
  },
  projects: [
    { name: 'desk', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } }
  ]
  // No webServer — each test spawns its own lif-serve via fixtures
});
