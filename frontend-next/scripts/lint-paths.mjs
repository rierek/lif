// `pnpm lint`: no root-absolute /api or /assets path in the client code.
// Such a path breaks the app behind a prefix (`/lif/`). Build URLs from
// document.baseURI (src/lib/paths.ts). typescript-eslint does not run on
// TypeScript 7 yet, so this is a text check over src/.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const rootAbsolute = /['"`]\/(api|assets)\b/;

/** The lines of `text` that open a string with a root-absolute /api or /assets path. */
export function rootAbsoluteLines(text) {
  return text.split('\n').flatMap((line, i) => (rootAbsolute.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && entry.name !== 'generated.ts') yield path;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const src = resolve(import.meta.dirname, '../src');
  let bad = 0;
  for (const file of sources(src)) {
    for (const { line, text } of rootAbsoluteLines(readFileSync(file, 'utf8'))) {
      console.error(`${file}:${line}: root-absolute /api or /assets path (use apiUrl() from @/lib/paths): ${text}`);
      bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
