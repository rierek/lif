// Copies the built lif and lif-serve to ~/.local/bin.
// Node rather than sh: on Windows mise runs inline task scripts with cmd.
import { copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const exe = process.platform === 'win32' ? '.exe' : '';
for (const name of ['lif', 'lif-serve']) {
  copyFileSync(join(root, name + exe), join(homedir(), '.local/bin', name + exe));
}
