// `pnpm lint`, two text checks over src/ (typescript-eslint does not run on TypeScript 7 yet):
// - no root-absolute /api or /assets path in the client code. Such a path breaks
//   the app behind a prefix (`/lif/`). Build URLs from document.baseURI (src/lib/paths.ts).
// - no status, type or priority name as a string literal. The names come from the
//   project file through the config API (src/lib/workflow.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const rootAbsolute = /['"`]\/(api|assets)\b/;
// The built-in status, type and priority names; a project file may rename or replace all of them.
const names = 'todo|in-progress|completed|scrapped|draft|milestone|epic|feature|bug|task|critical|high|normal|low|deferred';
const hardCodedName = new RegExp(`(['"\`])(${names})\\1`);
const cssName = new RegExp(`\\[[\\w-]+\\s*[~|^$*]?=\\s*(['"]?)(${names})\\1\\s*[\\]\\si]`);

/** The lines of `text` that open a string with a root-absolute /api or /assets path. */
export function rootAbsoluteLines(text) {
  return text.split('\n').flatMap((line, i) => (rootAbsolute.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

/** The lines of `text` that hold a built-in status, type or priority name as a whole string literal. */
export function hardCodedNameLines(text) {
  return text.split('\n').flatMap((line, i) => (hardCodedName.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

/** The lines of CSS `text` with an attribute selector on a built-in name, such as `[data-status=todo]`. */
export function cssNameLines(text) {
  return text.split('\n').flatMap((line, i) => (cssName.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && entry.name !== 'generated.ts') yield path;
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
    // The FEK markdown item names callout kinds (`todo`, `bug`, ...): Markdown syntax, not a workflow.
    if (/[\\/]components[\\/]markdown[\\/]/.test(file)) continue;
    const hits = file.endsWith('.css') ? cssNameLines(code) : hardCodedNameLines(code);
    for (const { line, text } of hits) {
      console.error(`${file}:${line}: hard-coded status, type or priority name (read it from useWorkflow() in @/lib/workflow): ${text}`);
      bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
