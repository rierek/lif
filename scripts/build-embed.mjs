// Copies the SvelteKit build into internal/web/dist for go:embed.
// Node rather than sh: on Windows mise runs inline task scripts with cmd.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = join(root, 'frontend/build');
const dist = join(root, 'internal/web/dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
// Like `cp -r frontend/build/* dist/`, which skips top-level dotfiles
for (const name of readdirSync(src)) {
  if (!name.startsWith('.')) cpSync(join(src, name), join(dist, name), { recursive: true });
}
writeFileSync(join(dist, '.gitkeep'), '');
