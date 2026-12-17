// First-load JavaScript of the production build, KB = 1000 bytes. Fails (exit 1) when
//   1. the sum is above `budgetBytes` of size-baseline.json (200 KB gzip),
//   2. the sum grew over `bytes` + `allowedStepBytes` (the stored baseline),
//   3. a chunk matching `forbiddenChunks` is in the static closure of the entry
//      (the editor and the graph load on demand, never with the first page), or
//   4. `.vite/` sits in the served folder.
// The sum: fresh Chromium context (empty cache), every .js requested until the network is
// idle after the list rendered, `gzip -9 -c <file> | wc -c` per file.
// Usage: node scripts/size.mjs [--update]   (after `pnpm build`; --update stores the sum as baseline)
// Env: LIF_DIST (served folder, default dist), LIF_BINARY and LIF_SERVE_BINARY (default: built into a temp folder),
//      LIF_SIZE_PORT.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const app = resolve(import.meta.dirname, '..');
const dist = resolve(process.env.LIF_DIST ?? join(app, 'dist'));
const baselineFile = join(app, 'size-baseline.json');
const update = process.argv.includes('--update');
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const forbidden = new RegExp(`(^|[-_.])(${baseline.forbiddenChunks.join('|')})([-_.]|$)`, 'i');
const failures = [];

// Static closure of the entry: the scripts and preloads of index.html, plus every chunk they
// import statically (`import"./x.js"`, `from"./x.js"`); `import("./x.js")` is dynamic and not followed.
function staticClosure() {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const entries = [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1]);
  const seen = new Set();
  const visit = (rel, from) => {
    const file = resolve(from, rel);
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*"(\.{1,2}\/[^"]+\.js)"/g)) visit(m[1], dirname(file));
  };
  for (const e of entries) visit(e, dist);
  return [...seen].map((f) => basename(f));
}

if (existsSync(join(dist, '.vite'))) failures.push(`${join(dist, '.vite')} would be served`);
for (const chunk of staticClosure()) {
  if (forbidden.test(chunk)) failures.push(`${chunk} is in the static closure of the entry`);
}

function finish(sum) {
  if (sum !== undefined) {
    if (update) {
      writeFileSync(baselineFile, JSON.stringify({ ...baseline, bytes: sum }, null, 2) + '\n');
      console.log(`baseline set to ${sum} B`);
    } else {
      console.log(`budget (<= ${baseline.budgetBytes}): ${sum <= baseline.budgetBytes ? 'PASS' : 'FAIL'}`);
      console.log(`baseline ${baseline.bytes} + ${baseline.allowedStepBytes}: ${sum <= baseline.bytes + baseline.allowedStepBytes ? 'PASS' : 'FAIL'}`);
      if (sum > baseline.budgetBytes) failures.push(`first load ${sum} B gzip is over the budget of ${baseline.budgetBytes} B`);
      if (sum > baseline.bytes + baseline.allowedStepBytes) {
        failures.push(`first load ${sum} B gzip grew by ${sum - baseline.bytes} B over the baseline ${baseline.bytes} B (allowed ${baseline.allowedStepBytes} B); lower it or run \`pnpm size --update\``);
      }
    }
  }
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exitCode = failures.length ? 1 : 0;
}

async function measure() {
  const dir = mkdtempSync(join(tmpdir(), 'lif-size-'));
  let server;
  try {
    let lif = process.env.LIF_BINARY;
    let lifServe = process.env.LIF_SERVE_BINARY;
    if (!lif || !lifServe) {
      lif = join(dir, 'lif');
      lifServe = join(dir, 'lif-serve');
      // mise pins Go on a dev machine; CI has Go on the PATH.
      const [go, ...pre] = (() => { try { execFileSync('mise', ['--version']); return ['mise', 'exec', '--', 'go']; } catch { return ['go']; } })();
      for (const [out, pkg] of [[lif, 'lif'], [lifServe, 'lif-serve']]) {
        execFileSync(go, [...pre, 'build', '-o', out, `./cmd/${pkg}`], { cwd: join(app, '..'), stdio: 'inherit' });
      }
    }
    const work = join(dir, 'repo');
    const git = (...a) => execFileSync('git', a, { cwd: work, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
    execFileSync('mkdir', [work]);
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'init');
    execFileSync(lif, ['init'], { cwd: work });
    for (const t of ['One', 'Two', 'Three']) execFileSync(lif, ['--lif-path', join(work, '.lif'), 'create', '--json', t, '-t', 'task', '-s', 'todo'], { cwd: work });

    const port = Number(process.env.LIF_SIZE_PORT ?? 23890);
    server = spawn(lifServe, ['--port', String(port), '--lif-path', join(work, '.lif'), '--ui-dir', dist], { cwd: work, env: { ...process.env, GIN_MODE: 'release' }, stdio: 'ignore' });

    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    const browser = await chromium.launch();
    const context = await browser.newContext(); // fresh, empty cache
    const page = await context.newPage();
    const js = new Set();
    page.on('request', (req) => { const p = new URL(req.url()).pathname; if (p.endsWith('.js')) js.add(p); });
    await page.goto(`http://127.0.0.1:${port}/items`);
    await page.getByRole('row', { name: /Three/ }).waitFor();
    await page.waitForLoadState('networkidle');
    const version = browser.version();
    await browser.close();

    let sum = 0;
    const rows = [];
    for (const p of [...js].sort()) {
      const gz = Number(execFileSync('sh', ['-c', 'gzip -9 -c "$1" | wc -c', 'sh', join(dist, p)]).toString().trim());
      rows.push([p, gz]);
      sum += gz;
    }
    console.log(`chromium ${version}`);
    for (const [p, gz] of rows) console.log(`${String(gz).padStart(8)}  ${p}`);
    console.log(`${String(sum).padStart(8)}  SUM first-load js gzip (${js.size} files)`);
    finish(sum);
  } finally {
    server?.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

// Closure problems need no browser.
if (failures.length) finish();
else await measure();
