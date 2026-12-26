// Runs the e2e suite: `node e2e/run.mjs [playwright test arguments]`. Everything a run builds or writes lives in its own
// temporary folder, so two runs at once (two shells, two worktrees) do not touch each other.
// No shell and no pnpm: every step is a Node script, so this works on stock Windows too.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { exe } from '../scripts/harness.mjs';

const app = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const bin = (pkg, path) => join(dirname(require.resolve(`${pkg}/package.json`)), path);

// Ctrl-C reaches the running step by itself (same process group or console), so it is only noted here: a second one
// would make Playwright quit without stopping its servers. SIGTERM and SIGHUP can reach this process alone: they are
// passed on as a Ctrl-C.
let step;
let stopped;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopped = signal;
    if (signal !== 'SIGINT') step?.kill('SIGINT');
  });
}

/** Runs one step and returns its exit code; a step that a signal ended counts 128 + the signal, as in a shell. */
const node = (args, env = process.env) =>
  new Promise((done, fail) => {
    step = spawn(process.execPath, args, { cwd: app, env, stdio: 'inherit' });
    step.once('error', fail);
    step.once('exit', (code, signal) => done(code ?? 128 + constants.signals[signal]));
  });

/** The exit code of the run: that of the first failing step, never 0 after a signal. */
async function run(dir) {
  const ui = join(dir, 'ui');
  const results = join(dir, 'results');
  const stop = (code) => code || (stopped ? 128 + constants.signals[stopped] : 0);

  // Build the app into the run folder; lif-serve serves it with --ui-dir (no embed needed).
  // The served folder holds no Vite manifest (build.manifest is off).
  // --bypass-lock: the outDir is this run's own, so a second run in the same worktree must not wait for the first.
  let code = stop(await node([bin('vite', 'bin/vite.js'), 'build', '--outDir', ui, '--emptyOutDir', '--bypass-lock']));
  if (code) return code;
  if (existsSync(join(ui, '.vite'))) {
    console.error('ui/.vite would be served');
    return 1;
  }

  // Pre-build both binaries so tests don't pay compilation cost
  console.log('Building test binaries...');
  code = stop(await node([join(app, 'scripts', 'harness.mjs'), 'build', dir]));
  if (code) return code;

  return stop(
    await node([bin('@playwright/test', 'cli.js'), 'test', ...process.argv.slice(2)], {
      ...process.env,
      LIF_BINARY: join(dir, `lif${exe}`),
      LIF_SERVE_BINARY: join(dir, `lif-serve${exe}`),
      LIF_UI_DIR: ui,
      LIF_E2E_OUT: results,
      LIF_VITE_CACHE: join(dir, 'vite-cache'),
      // The hooks of a developer machine would warn on every item the tests create.
      LIF_NO_HOOKS: '1'
    })
  );
}

const dir = mkdtempSync(join(tmpdir(), 'lif-e2e-run-'));
process.exitCode = 1; // stays when a step cannot start
try {
  process.exitCode = await run(dir);
} finally {
  // A failed run keeps its traces and screenshots in test-results/<run>.
  const results = join(dir, 'results');
  if (process.exitCode && existsSync(results)) cpSync(results, join(app, 'test-results', basename(dir)), { recursive: true });
  // Windows holds a just-closed file for a moment (virus scanner, a process that is still exiting).
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
