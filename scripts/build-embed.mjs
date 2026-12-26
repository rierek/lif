// Copies the build of the web UI into internal/web/dist for go:embed. An incomplete build fails and leaves the copy alone.
// Node rather than sh: on Windows mise runs inline task scripts with cmd.
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = join(root, 'frontend-next/dist');
const dist = join(root, 'internal/web/dist');

const missing = ['index.html', 'licences.txt'].filter((name) => !statSync(join(src, name), { throwIfNoEntry: false })?.size);
if (missing.length) {
  console.error(`build-embed: ${src} lacks ${missing.join(' and ')}; build the web UI first (pnpm build)`);
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
// Top-level dotfiles stay out, as with `cp -r dist/*`
for (const name of readdirSync(src)) {
  if (!name.startsWith('.')) cpSync(join(src, name), join(dist, name), { recursive: true });
}
writeFileSync(join(dist, '.gitkeep'), '');
