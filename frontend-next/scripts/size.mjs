// First-load JavaScript of the production build: gzip budget, KB = 1000 bytes.
// Fresh Chromium context (empty cache), every .js requested until the network is
// idle after the list rendered, `gzip -9 -c <file> | wc -c` per file, summed.
// Usage: node scripts/size.mjs   (after `pnpm build`; needs ../lif and ../lif-serve)
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const app = resolve(import.meta.dirname, '..');
const dist = process.env.LIF_DIST ?? join(app, 'dist');
const lif = join(app, '../lif');
const lifServe = join(app, '../lif-serve');
const port = Number(process.env.LIF_SIZE_PORT ?? 23890);
const LIMIT = 200 * 1000; // 200 KB gzip

const dir = mkdtempSync(join(tmpdir(), 'lif-size-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
git('init', '-q', '-b', 'main');
git('commit', '-q', '--allow-empty', '-m', 'init');
execFileSync(lif, ['init'], { cwd: dir });
for (const t of ['One', 'Two', 'Three']) execFileSync(lif, ['--lif-path', join(dir, '.lif'), 'create', '--json', t, '-t', 'task', '-s', 'todo'], { cwd: dir });
const server = spawn(lifServe, ['--port', String(port), '--lif-path', join(dir, '.lif'), '--ui-dir', dist], { cwd: dir, env: { ...process.env, GIN_MODE: 'release' }, stdio: 'ignore' });

try {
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
    const gz = Number(execFileSync('sh', ['-c', `gzip -9 -c "$1" | wc -c`, 'sh', join(dist, p)]).toString().trim());
    rows.push([p, gz]);
    sum += gz;
  }
  console.log(`chromium ${version}`);
  for (const [p, gz] of rows) console.log(`${String(gz).padStart(8)}  ${p}`);
  console.log(`${String(sum).padStart(8)}  SUM first-load js gzip (${js.size} files)`);
  console.log(`budget (<= ${LIMIT}): ${sum <= LIMIT ? 'PASS' : 'FAIL'}`);

  if (sum > LIMIT) process.exitCode = 1;
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
