// `pnpm lint`, two text checks over src/ (typescript-eslint does not run on TypeScript 7 yet):
// - no root-absolute /api or /assets path in the client code. Such a path breaks
//   the app behind a prefix (`/lif/`). Build URLs from document.baseURI (src/lib/paths.ts).
// - no status, type or priority name as a string literal. The names come from the
//   project file through the config API (src/lib/workflow.ts).
// - no colour literal, Tailwind palette class or custom property declaration outside
//   src/styles/. Components use the semantic tokens of src/styles/fek-theme.css.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const rootAbsolute = /['"`]\/(api|assets)\b/;
// The built-in status, type and priority names; a project file may rename or replace all of them.
const names = 'todo|in-progress|completed|scrapped|draft|milestone|epic|feature|bug|task|critical|high|normal|low|deferred';
const hardCodedName = new RegExp(`(['"\`])(${names})\\1`);
// Colour literals and palette classes, after the FEK gate (scripts/lint-patterns.mjs of the FEK repo).
const colourLiteral = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgba?|hsla?|hwb|oklab|oklch|lab|lch)\(/;
const paletteClass = /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\b/;
// `--x:` at the start of a line or after `;` or `{`. A quoted style key (`'--dock-h': v`) and a Tailwind
// arbitrary property (`[--drawer-px:1rem]`) are local layout variables, not theme tokens, and pass.
const propertyDeclaration = /(?:^|[;{])\s*--[\w-]+\s*:/;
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

/** The lines of `text` with a colour literal (hex, rgb, hsl, oklch, ...) or a Tailwind palette class. */
export function colourLines(text) {
  return text.split('\n').flatMap((line, i) => (colourLiteral.test(line) || paletteClass.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

/** The lines of `text` that declare a custom property (`--x: value;`). */
export function propertyDeclarationLines(text) {
  return text.split('\n').flatMap((line, i) => (propertyDeclaration.test(line) ? [{ line: i + 1, text: line.trim() }] : []));
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx|css|mdx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && entry.name !== 'generated.ts') yield path;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const src = resolve(import.meta.dirname, '../src');
  let bad = 0;
  for (const file of sources(src)) {
    const code = readFileSync(file, 'utf8');
    if (!relative(src, file).startsWith(`styles${sep}`)) {
      for (const { line, text } of colourLines(code)) {
        console.error(`${file}:${line}: colour literal or palette class outside src/styles (use a token from fek-theme.css): ${text}`);
        bad++;
      }
      for (const { line, text } of propertyDeclarationLines(code)) {
        console.error(`${file}:${line}: custom property declaration outside src/styles (declare tokens in fek-theme.css): ${text}`);
        bad++;
      }
    }
    for (const { line, text } of rootAbsoluteLines(code)) {
      console.error(`${file}:${line}: root-absolute /api or /assets path (use apiUrl() from @/lib/paths): ${text}`);
      bad++;
    }
    // The FEK markdown item names callout kinds (`todo`, `bug`, ...): Markdown syntax, not a workflow.
    // The sample data of the stories is a workflow of its own, written out in full.
    if (file.endsWith('markdown-format.ts') || relative(src, file).startsWith(`testing${sep}`)) continue;
    const hits = file.endsWith('.css') ? cssNameLines(code) : hardCodedNameLines(code);
    for (const { line, text } of hits) {
      console.error(`${file}:${line}: hard-coded status, type or priority name (read it from useWorkflow() in @/lib/workflow): ${text}`);
      bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
