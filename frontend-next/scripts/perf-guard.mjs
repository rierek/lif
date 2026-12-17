// Render-time guard (beans-fn1y): the items table at 2,100 items.
// Exit 1 when
//   - the time from the snapshot frame to the rendered table is above `limits.renderMs` (RUNS runs, each in a fresh page),
//   - a long animation frame is above `limits.frameMs` while the table renders or while a burst of 200 file writes lands,
//   - the table shows a different number of rows than the store holds, in sections or sorted flat.
// Exit 2: the guard could not run (no build, no binary).
// Usage: node scripts/perf-guard.mjs   (after `pnpm build`)
// Env: LIF_DIST (served folder, default dist), LIF_BINARY and LIF_SERVE_BINARY (default: built into a temp folder).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { buildItems, itemFile, writeStore } from './gen-store.mjs';

const app = resolve(import.meta.dirname, '..');
const dist = resolve(process.env.LIF_DIST ?? join(app, 'dist'));

/** Limits in ms. `renderMs` is the slowest of three measured runs plus 50 % (beans-fn1y); `frameMs` is the budget of one frame. */
export const limits = { renderMs: 28, frameMs: 100 };
const ITEMS = 2100;
const BURST = 200;
const RUNS = 3;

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
let port;
try {
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build in ${dist}: run pnpm build first`);
  const { lif, lifServe } = binaries(work);
  const store = join(work, 'store'); // fresh per run
  writeStore(store, lif, ITEMS);
  ({ server, port } = await serve(lifServe, store));

  const browser = await chromium.launch();
  try {
    const url = `http://127.0.0.1:${port}/items`;
    const items = buildItems(ITEMS);
    // One section line per configured status (an empty one too).
    const sections = (await (await fetch(`http://127.0.0.1:${port}/api/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{ statuses { name } }"}' })).json()).data.statuses.length;

    // In the page: long animation frames, and the moment the table shows the whole store (the commit that
    // brings the count line and the first row; measured with performance.now(), not with Event Timing).
    const instrument = (total) => {
      window.__loaf = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__loaf.push({ start: e.startTime, duration: e.duration }))).observe({
        type: 'long-animation-frame',
        buffered: true
      });
      new MutationObserver((_records, observer) => {
        const count = [...document.querySelectorAll('[role=status]')].some((s) => s.textContent === `${total} items`);
        if (count && document.querySelector('table[role=grid] tbody tr')) {
          window.__tableAt = performance.now();
          observer.disconnect();
        }
      }).observe(document, { childList: true, subtree: true, characterData: true });
    };
    const rowsOf = (page) => page.evaluate(() => Number(document.querySelector('table[role=grid]').getAttribute('aria-rowcount')) - 1);
    const frames = (page, from) => page.evaluate((t) => window.__loaf.filter((f) => f.start >= t).map((f) => f.duration), from);
    const frameCheck = (name, durations) => check(`${name}: longest frame`, Math.max(0, ...durations), limits.frameMs);
    const load = () => loadavg()[0].toFixed(1);

    // 1. Render at ITEMS, RUNS times in a fresh page.
    const renders = [];
    for (let run = 1; run <= RUNS; run++) {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const console_ = [];
            page.on('response', (r) => r.status() >= 400 && console_.push(`${r.status()} ${r.request().method()} ${r.url()}`));
      page.on('pageerror', (e) => console_.push(String(e).slice(0, 200)));
      await page.addInitScript(instrument, ITEMS);
      await page.goto(url, { waitUntil: 'commit' });
      await page.waitForFunction(() => window.__tableAt !== undefined, null, { timeout: 30_000 }).catch(async (err) => {
        const seen = await page.evaluate(() => ({ status: [...document.querySelectorAll('[role=status]')].map((s) => s.textContent), rows: document.querySelectorAll('tbody tr').length }));
        throw new Error(`${err.message}\nthe page shows ${JSON.stringify(seen)}\nconsole: ${console_.join(' | ')}`);
      });
      const { snapshotAt, tableAt } = await page.evaluate(() => ({
        snapshotAt: performance.getEntriesByName('lif:snapshot-frame').at(-1)?.startTime,
        tableAt: window.__tableAt
      }));
      if (snapshotAt === undefined) throw new Error('the page set no lif:snapshot-frame mark');
      renders.push(tableAt - snapshotAt);
      console.log(`render run ${run}: load ${load()}`);
      if (limits.renderMs !== null) check(`render run ${run}`, renders.at(-1), limits.renderMs);
      else console.log(`render run ${run}: ${renders.at(-1).toFixed(1)} ms (no limit set)`);
      frameCheck(`render run ${run}`, await frames(page, 0));

      // 2. Rows: one line per item plus one section line per status; a sort lists the items flat.
      if (run === 1) {
        const rows = await rowsOf(page);
        if (rows !== ITEMS + sections) failures.push(`table has ${rows} lines, want ${ITEMS + sections} (${ITEMS} items, ${sections} sections)`);
        await page.getByRole('button', { name: /^Title, column menu/ }).click();
        await page.getByRole('menuitemradio', { name: 'Ascending' }).click();
        await page.waitForFunction((want) => Number(document.querySelector('table[role=grid]').getAttribute('aria-rowcount')) - 1 === want, ITEMS, { timeout: 10_000 }).catch(async () => {
          failures.push(`sorted by title: table has ${await rowsOf(page)} lines, want ${ITEMS}`);
        });
      }

      // 3. A burst of BURST new files in one watcher batch: no frame above the limit.
      if (run === RUNS) {
        const t0 = await page.evaluate(() => performance.now());
        for (const item of buildItems(ITEMS + BURST).slice(ITEMS)) {
          const { name, text } = itemFile(item);
          writeFileSync(join(store, '.lif', name), text);
        }
        await page.waitForFunction((n) => [...document.querySelectorAll('[role=status]')].some((s) => s.textContent === `${n} items`), ITEMS + BURST, { timeout: 30_000 });
        console.log(`burst of ${BURST}: load ${load()}`);
        frameCheck('burst', await frames(page, t0));
      }
      await page.context().close();
    }
    console.log(`render: ${renders.map((r) => r.toFixed(1)).join(', ')} ms; limit would be ${(Math.max(...renders) * 1.5).toFixed(1)} ms`);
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
