// Render-time guard (beans-fn1y). SKELETON: store, server and browser run; the measurements wait for the
// items table (beans-de57), because they need its row selector.
// Fails (exit 1) when
//   1. the time from the snapshot frame to the rendered table is above `limits.renderMs`,
//   2. a long animation frame is above `limits.frameMs` while the table renders or 200 files change at once.
// Exit 2: the guard could not run (no binary, no measurement yet).
// Usage: node scripts/perf-guard.mjs   (after `pnpm build`)
// Env: LIF_DIST (served folder, default dist), LIF_BINARY and LIF_SERVE_BINARY (default: built into a temp folder).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { writeStore } from './gen-store.mjs';

const app = resolve(import.meta.dirname, '..');
const dist = resolve(process.env.LIF_DIST ?? join(app, 'dist'));

/** Limits in ms. `renderMs` is set from three measured runs plus 50 % (null until measured). */
export const limits = { renderMs: null, frameMs: 100 };
const ITEMS = 2100;
const BURST = 200;

const failures = [];
/** Records a failure when `value` is above `limit`. Below 16 ms measure with performance.now() around the commit, not Event Timing. */
export function check(name, value, limit) {
  console.log(`${name}: ${value.toFixed(1)} ms (limit ${limit} ms)`);
  if (value > limit) failures.push(`${name}: ${value.toFixed(1)} ms is above ${limit} ms`);
}

function binaries(work) {
  // mise pins Go on a dev machine; CI has Go on the PATH.
  const [go, ...pre] = (() => { try { execFileSync('mise', ['--version']); return ['mise', 'exec', '--', 'go']; } catch { return ['go']; } })();
  const root = join(app, '..');
  const binary = (env, name) => {
    if (process.env[env]) return process.env[env];
    const out = join(work, name);
    execFileSync(go, [...pre, 'build', '-o', out, join(root, 'cmd', name)], { stdio: 'inherit' });
    return out;
  };
  return { lif: binary('LIF_BINARY', 'lif'), lifServe: binary('LIF_SERVE_BINARY', 'lif-serve') };
}

/** lif-serve on a port it picks itself; the port comes from its own "Listening on" line. */
async function serve(lifServe, store) {
  const server = spawn(lifServe, ['--port', '0', '--lif-path', join(store, '.lif'), '--ui-dir', dist], {
    cwd: store,
    env: { ...process.env, GIN_MODE: 'release' }
  });
  server.stderr.resume();
  const port = await new Promise((done, fail) => {
    let out = '';
    server.once('exit', () => fail(new Error(`lif-serve exited\n${out}`)));
    server.stdout.on('data', (chunk) => {
      out += chunk;
      const m = /Listening on 127\.0\.0\.1:(\d+)/.exec(out);
      if (m) done(Number(m[1]));
    });
  });
  return { server, port };
}

const work = mkdtempSync(join(tmpdir(), 'lif-perf-'));
let server;
try {
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build in ${dist}: run pnpm build first`);
  const { lif, lifServe } = binaries(work);
  const store = join(work, 'store'); // fresh per run
  writeStore(store, lif, ITEMS);
  ({ server } = await serve(lifServe, store));

  const browser = await chromium.launch();
  try {
    // Measurements go here, once the items table exists (beans-de57):
    //   - open /items, wait for the rows, count them after render (selector independent of the titles),
    //   - time snapshot frame to rendered table, `check('render', ms, limits.renderMs)`,
    //   - PerformanceObserver 'long-animation-frame' during render and during BURST file writes in one batch.
    void BURST;
    throw new Error('measurements are not written yet: they wait for the items table (beans-de57)');
  } finally {
    await browser.close();
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 2;
} finally {
  server?.kill();
  rmSync(work, { recursive: true, force: true });
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
