// Render-time guard (beans-fn1y): the items table at 2,100 items.
// Exit 1 when
//   - the median time of RUNS runs (each in a fresh page) from the snapshot frame to the rendered table is above `limits.renderMs`,
//   - a long animation frame is above `limits.frameMs` while the table renders or while a burst of 200 file writes lands,
//   - the table shows a different number of rows than the store holds, in sections or sorted flat.
// Exit 2: the guard could not run (no build, no binary, no server).
// Usage: node scripts/perf-guard.mjs   (after `pnpm build`)
// Env: LIF_DIST (served folder, default dist), PERF_RENDER_MS (render limit in ms, above 0, default 28; empty counts as unset).
// Both binaries are always built fresh into a temp folder.
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { buildBurst, buildItems, itemFile, writeStore } from './gen-store.mjs';
import { buildBinaries, observeLoaf, startServe, stopProcess } from './harness.mjs';

// The hooks of a developer machine would warn on every item the generator writes.
process.env.LIF_NO_HOOKS = '1';
const app = resolve(import.meta.dirname, '..');
const dist = resolve(process.env.LIF_DIST ?? join(app, 'dist'));

/**
 * Limits in ms. `renderMs`: the 28 ms default is the slowest of 18 runs (13 to 18 ms) on a 32-core dev machine plus
 * 50 %; a GitHub runner is slower per thread, so CI sets PERF_RENDER_MS once a first CI measurement exists (beans-fn1y).
 * `frameMs` is the budget of one frame.
 */
// An empty PERF_RENDER_MS counts as unset (CI passes an empty value when its variable is not set).
const renderMs = Number(process.env.PERF_RENDER_MS?.trim() || 28);
const limits = { renderMs, frameMs: 100 };
if (!(limits.renderMs > 0 && Number.isFinite(limits.renderMs))) {
  console.error(`PERF_RENDER_MS must be a number above 0, got "${process.env.PERF_RENDER_MS}"`);
  process.exit(2);
}
const ITEMS = 2100;
const BURST = 200;
const RUNS = 5;

const failures = [];
/** Records a failure when `value` is above `limit`. Below 16 ms measure with performance.now() around the commit, not Event Timing. */
function check(name, value, limit) {
  console.log(`${name}: ${value.toFixed(1)} ms (limit ${limit} ms)`);
  if (value > limit) failures.push(`${name}: ${value.toFixed(1)} ms is above ${limit} ms`);
}

const work = mkdtempSync(join(tmpdir(), 'lif-perf-'));
let server;
let port;
try {
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build in ${dist}: run pnpm build first`);
  const { lif, lifServe } = buildBinaries(work);
  const store = join(work, 'store'); // fresh per run
  writeStore(store, lif, ITEMS);
  ({ server, port } = await startServe(lifServe, ['--lif-path', join(store, '.lif'), '--ui-dir', dist], { cwd: store }));

  const browser = await chromium.launch();
  try {
    const url = `http://127.0.0.1:${port}/items`;
    const items = buildItems(ITEMS);
    // One section line per configured status (an empty one too).
    const sections = (await (await fetch(`http://127.0.0.1:${port}/api/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{ statuses { name } }"}' })).json()).data.statuses.length;

    // In the page (next to `observeLoaf`): the moment the table shows the whole store (the commit that
    // brings the count line and the first row; measured with performance.now(), not with Event Timing).
    const instrument = (total) => {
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
      await page.addInitScript(observeLoaf);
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
      console.log(`render run ${run}: ${renders.at(-1).toFixed(1)} ms, load ${load()}`);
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
        for (const item of buildBurst(items, BURST)) {
          const { name, text } = itemFile(item);
          writeFileSync(join(store, '.lif', name), text);
        }
        await page.waitForFunction((n) => [...document.querySelectorAll('[role=status]')].some((s) => s.textContent === `${n} items`), ITEMS + BURST, { timeout: 30_000 });
        console.log(`burst of ${BURST}: load ${load()}`);
        frameCheck('burst', await frames(page, t0));
      }
      await page.context().close();
    }
    const sorted = [...renders].sort((a, b) => a - b);
    console.log(`render runs sorted: ${sorted.map((r) => r.toFixed(1)).join(', ')} ms; slowest x 1.5 = ${(sorted.at(-1) * 1.5).toFixed(1)} ms`);
    check(`render median of ${RUNS}`, sorted[Math.floor(RUNS / 2)], limits.renderMs);
  } finally {
    await browser.close();
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 2; // also when a failure was recorded before: an exception outranks exit 1
} finally {
  await stopProcess(server);
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode ||= 1;
}
