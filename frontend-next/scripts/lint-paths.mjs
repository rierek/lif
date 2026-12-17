// `pnpm lint`, two text checks over src/ (typescript-eslint does not run on TypeScript 7 yet):
// - no root-absolute /api or /assets path in the client code. Such a path breaks
//   the app behind a prefix (`/lif/`). Build URLs from document.baseURI (src/lib/paths.ts).
// - no status, type or priority name as a string literal. The names come from the
//   project file through the config API (src/lib/workflow.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const rootAbsolute = /['"`]\/(api|assets)\b/;
const hardCodedName = /(['"`])(todo|in-progress|completed|scrapped|draft|milestone|epic|feature|bug|task)\1/;

/** The lines of `text` that open a string with a root-absolute /api or /assets path. */
export function rootAbsoluteLines(text) {
  return text.split('\n').flatMap((line, i) => (rootAbsolute.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

/** The lines of `text` that hold a built-in status or type name as a whole string literal. */
export function hardCodedNameLines(text) {
  return text.split('\n').flatMap((line, i) => (hardCodedName.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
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
    const code = readFileSync(file, 'utf8');
    for (const { line, text } of rootAbsoluteLines(code)) {
      console.error(`${file}:${line}: root-absolute /api or /assets path (use apiUrl() from @/lib/paths): ${text}`);
      bad++;
    }
    for (const { line, text } of hardCodedNameLines(code)) {
      console.error(`${file}:${line}: hard-coded status or type name (read it from useWorkflow() in @/lib/workflow): ${text}`);
      bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
