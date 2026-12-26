// First-load JavaScript of the production build, KB = 1000 bytes. Fails (exit 1) when
//   1. the sum is above `budgetBytes` of size-baseline.json (200 KB gzip),
//   2. the sum grew over `bytes` + `allowedStepBytes` (the stored baseline), or
//   3. `.vite/` sits in the served folder, or
//   4. a part that loads on demand (`lazyBudgets`: the chunk name) is over its budget: its script and style sheet and every chunk
//      its script imports, less what the entry and the chunk that loads it hold already.
// (The editor and the graph must load on demand: the build itself fails when a module matching
// `forbiddenModules` is in the static closure of the entry; see first-load-guard.ts.)
// The sum: fresh Chromium context (empty cache), every .js requested until the network is
// idle after the list rendered, gzip level 9 per file (node:zlib: stock Windows has no gzip program).
// Usage: node scripts/size.mjs [--update]   (after `pnpm build`; --update stores the sum as baseline)
// Env: LIF_DIST (served folder, default dist). Both binaries are always built fresh into a temp folder.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { buildBinaries, startServe, stopProcess } from './harness.mjs';

// The hooks of a developer machine would warn on every item created below.
process.env.LIF_NO_HOOKS = '1';
const app = resolve(import.meta.dirname, '..');
const dist = resolve(process.env.LIF_DIST ?? join(app, 'dist'));
const baselineFile = join(app, 'size-baseline.json');
const update = process.argv.includes('--update');
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const failures = [];

if (existsSync(join(dist, '.vite'))) failures.push(`${join(dist, '.vite')} would be served`);

const gzipped = (file) => gzipSync(readFileSync(file), { level: 9 }).length;

// The files of a chunk are `<name>-<hash>.js` and `.css` under assets/. A name that finds none is a failure: the check must not pass empty.
const assets = existsSync(join(dist, 'assets')) ? readdirSync(join(dist, 'assets')) : [];
const scripts = new Map(assets.filter((file) => file.endsWith('.js')).map((file) => [file, readFileSync(join(dist, 'assets', file), 'utf8')]));

/** The scripts and everything they import statically (`from"./x.js"`, `import"./x.js"`; a dynamic `import(` is not followed). */
function closure(files) {
  const seen = new Set(files);
  for (const file of seen) for (const [, next] of scripts.get(file).matchAll(/\b(?:from|import)\s*["'`]\.\/([^"'`]+\.js)/g)) seen.add(next);
  return seen;
}

const entry = scripts.size ? [...readFileSync(join(dist, 'index.html'), 'utf8').matchAll(/assets\/([^"]+\.js)"/g)].map((match) => match[1]) : [];

for (const [name, budget] of Object.entries(baseline.lazyBudgets)) {
  const own = assets.filter((file) => new RegExp(`^${name}-[\\w-]{8}\\.(js|css)$`).test(file));
  const chunks = own.filter((file) => file.endsWith('.js'));
  const loaders = [...scripts.keys()].filter((file) => chunks.some((chunk) => new RegExp(`import\\(\\s*["'\`]\\./${chunk}`).test(scripts.get(file))));
  const loaded = closure([...entry, ...loaders]);
  const files = [...own.filter((file) => file.endsWith('.css')), ...[...closure(chunks)].filter((file) => !loaded.has(file))];
  const sizes = files.map((file) => [file, gzipped(join(dist, 'assets', file))]);
  const sum = sizes.reduce((total, [, size]) => total + size, 0);
  const found = chunks.length > 0 && loaders.length > 0;
  for (const [file, size] of sizes) console.log(`${String(size).padStart(8)}    ${file}`);
  console.log(`${String(sum).padStart(8)}  ${name} (lazy, ${files.length} files, <= ${budget}): ${found && sum <= budget ? 'PASS' : 'FAIL'}`);
  if (!found) failures.push(`lazy part ${name}: no chunk, or none that loads it, in ${join(dist, 'assets')}`);
  else if (sum > budget) failures.push(`lazy part ${name} is ${sum} B gzip, over its budget of ${budget} B`);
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
    const { lif, lifServe } = buildBinaries(dir);
    const work = join(dir, 'repo');
    const git = (...a) => execFileSync('git', a, { cwd: work, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
    mkdirSync(work);
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'init');
    execFileSync(lif, ['init'], { cwd: work });
    for (const t of ['One', 'Two', 'Three']) execFileSync(lif, ['--lif-path', join(work, '.lif'), 'create', '--json', t, '-t', 'task', '-s', 'todo'], { cwd: work });

    let port;
    ({ server, port } = await startServe(lifServe, ['--lif-path', join(work, '.lif'), '--ui-dir', dist], { cwd: work }));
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
      const gz = gzipped(join(dist, p));
      rows.push([p, gz]);
      sum += gz;
    }
    console.log(`chromium ${version}`);
    for (const [p, gz] of rows) console.log(`${String(gz).padStart(8)}  ${p}`);
    console.log(`${String(sum).padStart(8)}  SUM first-load js gzip (${js.size} files)`);
    finish(sum);
  } finally {
    await stopProcess(server);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

// A folder problem needs no browser.
if (failures.length) finish();
else await measure();
