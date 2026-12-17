import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  // A retry hides a flake: only CI retries.
  retries: process.env.CI ? 2 : 0,
  workers: 4,
  use: {
    trace: 'on-first-retry'
  }
  // No webServer — each test spawns its own lif-serve via fixtures
});
