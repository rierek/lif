import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const PROJECT_ROOT = join(import.meta.dirname, '../..');

function run(cmd: string, args: string[]) {
  execFileSync(cmd, args, { cwd: PROJECT_ROOT, stdio: 'inherit' });
}

/**
 * Builds what the fixtures need once per run, so tests don't pay compilation
 * cost. This runs in Node rather than a shell script so `playwright test`
 * works the same on every OS, including Windows without bash.
 */
export default function globalSetup() {
  // Make sure we have an embedded frontend built
  if (!existsSync(join(PROJECT_ROOT, 'internal/web/dist/index.html'))) {
    console.log('Building frontend...');
    run('mise', ['run', 'build:embed']);
  }

  console.log('Building test binaries...');
  // Node cannot spawn the binaries on Windows without the extension
  const exe = process.platform === 'win32' ? '.exe' : '';
  const lif = join(PROJECT_ROOT, `lif${exe}`);
  const lifServe = join(PROJECT_ROOT, `lif-serve${exe}`);
  run('mise', ['exec', '--', 'go', 'build', '-o', lif, './cmd/lif']);
  run('mise', ['exec', '--', 'go', 'build', '-o', lifServe, './cmd/lif-serve']);

  // Workers inherit these
  process.env.LIF_BINARY = lif;
  process.env.LIF_SERVE_BINARY = lifServe;
}
