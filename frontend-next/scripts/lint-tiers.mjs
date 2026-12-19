// `pnpm lint`, the tier rules of the atomic model (frontend-next/AGENTS.md, "Levels and placement"),
// a port of the tier-path, tier-boundary and no-raw-primitive rules of the atomic model plus lif's stricter ones.
// The level of a component file is the first part of the title of its colocated story; a route in
// src/routes/ is a Page by its path. FEK copies (README.md table) take no part.
// - story-coverage:   a lif component file has a story with a ranked title (the design docs in src/design/ excepted).
// - tier-boundary:    no import, re-export or import() of a part of a higher rank; type-only imports are free.
// - no-raw-primitive: <button input select textarea> only in Foundations, Layouts and Atoms.
// - compose-only:     an Organism or a Page has no lowercase element (also not through createElement or jsx),
//                     no className, no style (also not in a spread object literal) and one JSX part.
// - retired-name:     no import of a file that the register marks retired.
// - page-root:        a view (a route `component` in src/router.tsx) returns a Layout at its root (SplitView, AppShell).
// Today's violations are frozen in lint-tiers-baseline.json: a new one fails, and a count below the baseline
// fails until the baseline is lowered (`node scripts/lint-tiers.mjs --write-baseline`). The baseline may not
// grow over its reference: its state at the merge base with the integration line (BASE_LINE), else the first
// commit that added it.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { parseAst } from 'vite';

/** The integration line whose merge base holds the reference of a baseline. */
export const BASE_LINE = 'release/web-ui';

/** The rank of each story area; Lab and Conventions have none. */
export const RANKS = { Foundations: 0, Layouts: 0, Atoms: 1, Molecules: 2, Organisms: 3, Pages: 4 };
const RAW = new Set(['button', 'input', 'select', 'textarea']);
export const storyTitle = /(?:\bmeta\b[^=\n]*=|export default)\s*\{\s*title:\s*(['"`])([^'"`]+)\1/;
const read = (path) => readFileSync(path, 'utf8');
const posix = (path) => path.split(sep).join('/');

/** The paths (relative to the app) of the FEK copies, read from the README table; a folder ends with `/`. */
export function fekCopies(readme) {
  return [...readme.matchAll(/^\|\s*`[\w-]+`\s*\|\s*`(src\/[^`]+)`/gm)].map((m) => m[1]);
}

const EXTENSION = /\.(tsx?|css|mdx|m?js)$/;

/**
 * The absolute paths (no extension) of the files the register marks retired; a folder keeps its `/`.
 * A register path starting with `src/` is relative to the app, any other to `src/components/`.
 */
export function retiredPaths(register, app) {
  const paths = new Set();
  for (const line of register.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.at(-2) !== 'retired') continue;
    for (const [, path] of line.matchAll(/`([\w./-]+(?:\.(?:tsx?|css|mdx)|\/))`/g)) {
      const full = path.startsWith('src/') ? join(app, path) : join(app, 'src', 'components', path);
      paths.add(path.endsWith('/') ? `${full}/` : full.replace(EXTENSION, ''));
    }
  }
  return paths;
}

/**
 * The reference of the baseline file `path` (relative to the repository root): the file at the merge base of HEAD
 * and BASE_LINE (local, else `origin/`), else the file as the first commit that added it wrote it (a delete and re-add does not reset it).
 * Null when git or both refs are unavailable (a shallow clone).
 */
export function baselineReference(path, cwd) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const at = (rev) => JSON.parse(git('show', `${rev}:${path}`));
  // The integration line as a local branch, else as the remote branch of a clone that never checked it out.
  for (const line of [BASE_LINE, `origin/${BASE_LINE}`]) {
    try {
      return at(git('merge-base', 'HEAD', line).trim());
    } catch {
      // try the next ref
    }
  }
  try {
    // `--reverse` runs after any `-n` limit, so take the first line of the full list.
    const added = git('log', '--diff-filter=A', '--reverse', '--format=%H', '--', `:(top)${path}`).split('\n')[0];
    return added ? at(added) : null;
  } catch {
    return null;
  }
}

/** The entries of `baseline` (counts per file and rule) above its reference `base`: a hand raise. */
export function raisedOver(baseline, base) {
  const problems = [];
  for (const [file, rules] of Object.entries(baseline)) {
    for (const [rule, n] of Object.entries(rules)) {
      const allowed = base[file]?.[rule] ?? 0;
      if (n > allowed) problems.push(`${file}: ${rule}: the baseline says ${n}, its reference ${allowed}. The baseline only shrinks; fix the violation instead.`);
    }
  }
  return problems;
}

function* nodes(node) {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object') continue;
    if (Array.isArray(n)) stack.push(...n);
    else {
      if (typeof n.type === 'string') yield n;
      for (const key in n) if (key !== 'type' && n[key] && typeof n[key] === 'object') stack.push(n[key]);
    }
  }
}

const hasJsx = (node) => {
  for (const n of nodes(node)) if (n.type === 'JSXElement' || n.type === 'JSXFragment') return true;
  return false;
};
const isFunction = (n) => n?.type === 'ArrowFunctionExpression' || n?.type === 'FunctionExpression';
const capital = (name) => /^[A-Z]/.test(name ?? '');

/** The local module specifiers a file imports at run time: imports, re-exports, import(); type-only ones skipped. */
export function importsOf(ast) {
  const found = [];
  for (const n of nodes(ast)) {
    if (n.type === 'ImportDeclaration') {
      const typeOnly = n.importKind === 'type' || (n.specifiers.length > 0 && n.specifiers.every((s) => s.importKind === 'type'));
      if (!typeOnly) found.push({ spec: n.source.value, start: n.start });
    } else if ((n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') && n.source) {
      if (n.exportKind !== 'type') found.push({ spec: n.source.value, start: n.start });
    } else if (n.type === 'ImportExpression' && typeof n.source?.value === 'string') {
      found.push({ spec: n.source.value, start: n.start });
    }
  }
  return found;
}

/**
 * The parts of a file: each top-level definition that holds JSX, and each capitalised function inside one
 * that holds JSX. `exported` marks a part the module exports.
 */
export function partsOf(ast) {
  const exported = new Set();
  for (const s of ast.body) {
    if (s.type === 'ExportNamedDeclaration' && !s.declaration) for (const sp of s.specifiers) exported.add(sp.local.name ?? sp.local.value);
    if (s.type === 'ExportDefaultDeclaration' && s.declaration.type === 'Identifier') exported.add(s.declaration.name);
  }
  const parts = [];
  for (const s of ast.body) {
    const wrapped = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration';
    const decl = wrapped ? s.declaration : s;
    if (!decl) continue;
    const defs = decl.type === 'VariableDeclaration' ? decl.declarations : [decl];
    for (const def of defs) {
      if (!hasJsx(def)) continue;
      const name = def.id?.name ?? (s.type === 'ExportDefaultDeclaration' ? 'default' : '(statement)');
      parts.push({ name, start: def.start, exported: wrapped || exported.has(name) });
      for (const n of nodes(def)) {
        if (n === def) continue;
        const inner =
          (n.type === 'FunctionDeclaration' && capital(n.id?.name) && n.id.name) ||
          (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && capital(n.id.name) && isFunction(n.init) && n.id.name);
        if (inner && hasJsx(n)) parts.push({ name: inner, start: n.start, exported: false });
      }
    }
  }
  return parts;
}

/** The lowercase JSX elements and the className and style attributes of a file. */
export function markupOf(ast) {
  const elements = [];
  const attributes = [];
  const look = (name) => name === 'className' || name === 'style';
  for (const n of nodes(ast)) {
    if (n.type === 'CallExpression') {
      // createElement('div'), React.createElement('div'), jsx('div', ...): an element by another name.
      const callee = n.callee.type === 'MemberExpression' ? n.callee.property.name : n.callee.name;
      const tag = n.arguments[0];
      if (/^(?:createElement|jsxs?|jsxDEV)$/.test(callee ?? '') && typeof tag?.value === 'string' && /^[a-z]/.test(tag.value)) elements.push({ name: tag.value, start: n.start });
    }
    if (n.type !== 'JSXOpeningElement') continue;
    if (n.name.type === 'JSXIdentifier' && /^[a-z]/.test(n.name.name)) elements.push({ name: n.name.name, start: n.start });
    for (const a of n.attributes) {
      if (a.type === 'JSXAttribute' && look(a.name.name)) attributes.push({ name: a.name.name, start: a.start });
      // {...{ className }}: the same attribute through a spread object literal.
      if (a.type === 'JSXSpreadAttribute' && a.argument.type === 'ObjectExpression') {
        for (const p of a.argument.properties) {
          const key = p.key?.name ?? p.key?.value;
          if (p.type === 'Property' && look(key)) attributes.push({ name: key, start: p.start });
        }
      }
    }
  }
  return { elements, attributes };
}

const unparen = (n) => (n?.type === 'ParenthesizedExpression' ? unparen(n.expression) : n);

/** The JSX a top-level part returns: the last `return` of its own body, or the body of an arrow function. */
export function rootOf(ast, start) {
  for (const s of ast.body) {
    const decl = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s;
    const defs = decl?.type === 'VariableDeclaration' ? decl.declarations : [decl];
    const def = defs.find((d) => d?.start === start);
    if (!def) continue;
    const fn = def.type === 'VariableDeclarator' ? def.init : def;
    if (fn?.body?.type !== 'BlockStatement') return unparen(fn?.body);
    return unparen(fn.body.body.filter((st) => st.type === 'ReturnStatement').at(-1)?.argument);
  }
  return null;
}

/** The module specifier a local name is imported from. */
const importOf = (ast, name) =>
  ast.body.find((s) => s.type === 'ImportDeclaration' && s.specifiers.some((sp) => sp.local.name === name))?.source.value ?? null;

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) && entry.name !== 'generated.ts') yield path;
  }
}

/**
 * The component files of the app in `app` and how to read them: each file's level and rank (from its story title, or
 * Pages by path), the resolution of a local import specifier, the FEK copies and the retired register paths. Shared by
 * `scan` and `scripts/gen-composition.mjs`.
 */
export function model(app) {
  const src = join(app, 'src');
  const readme = join(app, 'README.md');
  const register = join(src, 'design', 'register.mdx');
  const fek = existsSync(readme) ? fekCopies(read(readme)) : [];
  const retired = existsSync(register) ? retiredPaths(read(register), app) : new Set();
  const rel = (path) => posix(relative(app, path));
  const isFek = (path) => fek.some((p) => (p.endsWith('/') ? rel(path).startsWith(p) : rel(path) === p));
  const files = new Set(sources(src));

  const levels = new Map();
  const levelOf = (path) => {
    if (!levels.has(path)) {
      let level = null;
      if (path.endsWith('.tsx') && !path.endsWith('.stories.tsx')) {
        if (dirname(path) === join(src, 'routes')) level = 'Pages';
        else {
          const story = path.replace(/\.tsx$/, '.stories.tsx');
          const area = files.has(story) ? storyTitle.exec(read(story))?.[2].split('/')[0] : undefined;
          if (area in RANKS) level = area;
        }
      }
      levels.set(path, level);
    }
    return levels.get(path);
  };
  const rankOf = (path) => (levelOf(path) === null ? null : RANKS[levelOf(path)]);
  const pathOf = (from, spec) => (spec.startsWith('@/') ? join(src, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null);
  const resolveSpec = (from, spec) => {
    const base = pathOf(from, spec);
    if (!base) return null;
    return [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find((c) => files.has(c)) ?? null;
  };
  // A retired file is gone, so its import resolves to no file: compare the path the specifier names.
  const isRetired = (from, spec) => {
    const base = pathOf(from, spec)?.replace(EXTENSION, '');
    return base !== undefined && [...retired].some((r) => (r.endsWith('/') ? `${base}/`.startsWith(r) : base === r || join(base, 'index') === r));
  };
  return { src, files, rel, isFek, levelOf, rankOf, resolveSpec, isRetired };
}

/** The views: the files that `src/router.tsx` mounts as a route `component`. */
function viewsOf(src, resolveSpec) {
  const router = join(src, 'router.tsx');
  if (!existsSync(router)) return new Set();
  const ast = parseAst(read(router), { lang: 'tsx' });
  const views = new Set();
  for (const n of nodes(ast)) {
    if (n.type !== 'Property' || (n.key?.name ?? n.key?.value) !== 'component' || n.value?.type !== 'Identifier') continue;
    const spec = importOf(ast, n.value.name);
    const target = spec && resolveSpec(router, spec);
    if (target) views.add(target);
  }
  return views;
}

/** Every tier violation of the app in `app`: `{ file, line, rule, message }`, `file` relative to the app. */
export function scan(app) {
  const { src, files, rel, isFek, levelOf, rankOf, resolveSpec, isRetired } = model(app);
  const views = viewsOf(src, resolveSpec);
  const out = [];
  for (const file of files) {
    if (isFek(file)) continue;
    const code = read(file);
    const lineOf = (start) => code.slice(0, start).split('\n').length;
    const add = (start, rule, message) => out.push({ file: rel(file), line: lineOf(start), rule, message });
    let ast;
    try {
      ast = parseAst(code, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' });
    } catch (error) {
      add(error.pos ?? 0, 'parse', `${(error.message.split('\n')[1] ?? error.message).replace(/\.$/, '')}. Fix the syntax; pnpm typecheck shows the details.`);
      continue;
    }
    const story = file.endsWith('.stories.tsx');
    const level = levelOf(file);
    const rank = rankOf(file);
    const imports = importsOf(ast);

    for (const { spec, start } of imports) {
      if (isRetired(file, spec)) add(start, 'retired-name', `imports "${spec}", a file the register marks retired. Use the part that replaced it (src/design/register.mdx).`);
    }
    if (story || !file.endsWith('.tsx')) continue;

    const parts = partsOf(ast);
    // The design docs (src/design/: Foundations specimens, conventions) are no app parts.
    if (level === null && parts.some((p) => p.exported) && !rel(file).startsWith('src/design/')) {
      add(0, 'story-coverage', `component file without a ranked story. Add ${basename(file, '.tsx')}.stories.tsx with the title '<Layouts|Atoms|Molecules|Organisms>/<Name>' and its register row.`);
    }
    if (rank !== null) {
      for (const { spec, start } of imports) {
        const target = resolveSpec(file, spec);
        const targetRank = target ? rankOf(target) : null;
        if (targetRank !== null && targetRank > rank) {
          add(start, 'tier-boundary', `${level} imports ${rel(target)} (${levelOf(target)}). Import only parts of the same rank or below; move the shared piece down or compose from above.`);
        }
      }
    }
    const { elements, attributes } = markupOf(ast);
    if (rank === null || rank > 1) {
      for (const e of elements.filter((e) => RAW.has(e.name))) {
        add(e.start, 'no-raw-primitive', `<${e.name}> in ${level ?? 'a file without level'}: raw primitives live in Atoms and Layouts. Use the atom (Button for <button>).`);
      }
    }
    if (rank !== null && rank >= 3) {
      for (const e of elements) add(e.start, 'compose-only', `<${e.name}> in ${level}: compose registered parts; move the markup into a Layout, Atom or Molecule.`);
      for (const a of attributes) add(a.start, 'compose-only', `${a.name} in ${level}: compose registered parts; the look belongs to a Layout, Atom or Molecule.`);
      const main = parts.find((p) => p.exported) ?? parts[0];
      for (const p of parts.filter((p) => p !== main)) add(p.start, 'compose-only', `inline part ${p.name} in ${level}: one JSX part per file; move it into its own registered file.`);
    }
    if (level === 'Pages' && views.has(file)) {
      const main = parts.find((p) => p.exported) ?? parts[0];
      const root = main && rootOf(ast, main.start);
      const name = root?.type === 'JSXElement' && root.openingElement.name.type === 'JSXIdentifier' ? root.openingElement.name.name : null;
      const spec = name && importOf(ast, name);
      const target = spec ? resolveSpec(file, spec) : null;
      if (!target || levelOf(target) !== 'Layouts') {
        add(root?.start ?? main?.start ?? 0, 'page-root', `the view returns ${name ? `<${name}>` : 'no element'} at its root; a Page returns a Layout (SplitView, AppShell) and fills its slots.`);
      }
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** Violations counted per file and rule. */
export function countOf(violations) {
  const counts = {};
  for (const { file, rule } of violations) {
    counts[file] ??= {};
    counts[file][rule] = (counts[file][rule] ?? 0) + 1;
  }
  return counts;
}

/** The problems of `violations` against `baseline` (counts per file and rule): new violations and stale counts. */
export function compare(violations, baseline) {
  const counts = countOf(violations);
  const problems = [];
  for (const [file, rules] of Object.entries(counts)) {
    for (const [rule, n] of Object.entries(rules)) {
      const allowed = baseline[file]?.[rule] ?? 0;
      if (n <= allowed) continue;
      for (const v of violations.filter((v) => v.file === file && v.rule === rule)) problems.push(`${v.file}:${v.line}: ${v.rule}: ${v.message}`);
      if (allowed) problems.push(`${file}: ${rule}: ${n} found, the baseline allows ${allowed}; fix the new one above.`);
    }
  }
  for (const [file, rules] of Object.entries(baseline)) {
    for (const [rule, allowed] of Object.entries(rules)) {
      const n = counts[file]?.[rule] ?? 0;
      if (n < allowed) problems.push(`${file}: ${rule}: ${n} left, the baseline says ${allowed}. Lower it: node scripts/lint-tiers.mjs --write-baseline`);
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = resolve(import.meta.dirname, '..');
  const baselinePath = join(import.meta.dirname, 'lint-tiers-baseline.json');
  const baseline = existsSync(baselinePath) ? JSON.parse(read(baselinePath)) : {};
  const violations = scan(app);
  const problems = compare(violations, baseline);
  const base = baselineReference('frontend-next/scripts/lint-tiers-baseline.json', app);
  if (base) problems.push(...raisedOver(baseline, base));
  else console.error('lint-tiers: note: git or the reference of the baseline is unavailable; the hand-raise check is skipped.');
  if (process.argv.includes('--write-baseline')) {
    const counts = countOf(violations);
    const raised = existsSync(baselinePath) && Object.entries(counts).some(([f, r]) => Object.entries(r).some(([k, n]) => n > (baseline[f]?.[k] ?? 0)));
    if (raised) {
      console.error(problems.join('\n'));
      console.error('lint-tiers: the baseline only shrinks; fix the new violations above first.');
      process.exit(1);
    }
    const sorted = Object.fromEntries(Object.keys(counts).sort().map((f) => [f, Object.fromEntries(Object.entries(counts[f]).sort())]));
    writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 2)}\n`);
    process.exit(0);
  }
  for (const p of problems) console.error(p);
  process.exit(problems.length ? 1 : 0);
}
