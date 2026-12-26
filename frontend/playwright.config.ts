import { defineConfig } from '@playwright/test';
import { SIZES } from './src/lib/breakpoints';

const TIMING = /@timing/;
// The sizes of the Storybook viewport presets Desktop and Phone (src/lib/breakpoints.ts).
const DESK = { viewport: { ...SIZES.desktop } };
const PHONE = { viewport: { ...SIZES.phone }, hasTouch: true };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  // A retry hides a flake: only CI retries.
  retries: process.env.CI ? 2 : 0,
  workers: 4,
  // run.mjs gives every run its own output folder, so two runs at once do not clobber each other.
  outputDir: process.env.LIF_E2E_OUT,
  use: {
    trace: 'on-first-retry'
  },
  projects: [
    { name: 'desk', grepInvert: TIMING, use: DESK },
    { name: 'phone', grepInvert: TIMING, use: PHONE },
    // A test with a time or frame limit carries `{ tag: '@timing' }` and runs here: one at a time, after the
    // functional projects (under parallel load a limit of a few ms or frames flakes). `pnpm test:e2e` runs only
    // desk and phone; `pnpm test:timing` runs this project. A spec that needs a
    // phone viewport sets it itself (`test.use({ viewport })`).
    // The Content-Security-Policy, the sign-in and the typing into a box just opened, in the engine of the iPhone. Not part of `pnpm test:e2e`: it needs `playwright install webkit`.
    { name: 'webkit', testMatch: ['csp.spec.ts', 'signin.spec.ts', 'title-box.spec.ts'], use: { ...DESK, browserName: 'webkit' } },
    { name: 'perf', grep: TIMING, workers: 1, dependencies: ['desk', 'phone'], use: DESK }
  ]
  // No webServer — each test spawns its own lif-serve via fixtures
});
