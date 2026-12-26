// The composition diagram of every part Docs page, from the real import tree of the registered parts (after Sproutling's
// gen-composition). Per part one Mermaid flowchart: left the parts it uses, right the parts and pages that use it, each
// edge labelled with the literal props passed at the JSX site (at most three). The diagram sits between the AUTOGEN
// markers of the page's `## Composition` section, which the script adds after `## Preview` when it is missing.
//   node scripts/gen-composition.mjs           write the diagrams
//   node scripts/gen-composition.mjs --check   fail (exit 1) on a page whose diagram is not the generated one (`pnpm lint`)
// Import resolution and levels come from scripts/lint-tiers.mjs, so both read the same tree.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseAst } from 'vite';
import { model, storyTitle } from './lint-tiers.mjs';

export const START = '{/* AUTOGEN:composition START */}';
export const END = '{/* AUTOGEN:composition END */}';
const COMPONENT_LEVELS = ['Layouts', 'Atoms', 'Molecules', 'Organisms'];
const SINGULAR = { Layouts: 'Layout', Atoms: 'Atom', Molecules: 'Molecule', Organisms: 'Organism', Pages: 'Page' };
const MAX_PROPS = 3;
const read = (path) => readFileSync(path, 'utf8');
const pascal = (kebab) => kebab.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());

function* walk(node) {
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

/** The local names a file binds to a module at run time: imported names and `const X = lazy(() => import(...))`. */
export function localNames(ast) {
  const names = [];
  for (const s of ast.body) {
    if (s.type === 'ImportDeclaration' && s.importKind !== 'type') {
      for (const sp of s.specifiers) if (sp.importKind !== 'type') names.push({ local: sp.local.name, spec: s.source.value });
    }
    const decl = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
    for (const d of decl?.type === 'VariableDeclaration' ? decl.declarations : []) {
      const lazy = [...walk(d.init)].find((n) => n.type === 'ImportExpression' && typeof n.source?.value === 'string');
      if (lazy) names.push({ local: d.id.name, spec: lazy.source.value });
    }
  }
  return names;
}

/** The literal props (strings and booleans) at the JSX sites of `name`, in source order, without `key`, `className`, `style` and `data-*`. */
export function literalProps(ast, name) {
  const found = [];
  for (const n of walk(ast)) {
    if (n.type !== 'JSXOpeningElement' || n.name.type !== 'JSXIdentifier' || n.name.name !== name) continue;
    for (const a of n.attributes) {
      if (a.type !== 'JSXAttribute' || a.name.type !== 'JSXIdentifier') continue;
      const key = a.name.name;
      if (['key', 'className', 'style'].includes(key) || key.startsWith('data-')) continue;
      const value = a.value === null ? true : a.value.type === 'Literal' ? a.value.value : a.value.expression?.type === 'Literal' ? a.value.expression.value : undefined;
      if (typeof value === 'string' || typeof value === 'boolean') found.push({ at: a.start, text: `${key}=${value}` });
    }
  }
  return [...new Set(found.sort((x, y) => x.at - y.at).map((f) => f.text))].slice(0, MAX_PROPS);
}

/** Every registered part and page (FEK copies and Foundations excluded): its name, level and the parts it uses with the props. */
export function composition(app) {
  const m = model(app);
  const parts = new Map();
  for (const file of m.files) {
    const level = m.levelOf(file);
    if (!level || !(level in SINGULAR) || m.isFek(file)) continue;
    const story = file.replace(/\.tsx$/, '.stories.tsx');
    const title = existsSync(story) ? storyTitle.exec(read(story))?.[2] : undefined;
    parts.set(file, { file, level, name: title?.split('/')[1] ?? pascal(basename(file, '.tsx')), uses: new Map() });
  }
  for (const part of parts.values()) {
    const ast = parseAst(read(part.file), { lang: 'tsx' });
    for (const { local, spec } of localNames(ast)) {
      let target = m.resolveSpec(part.file, spec);
      // A module that only names lazy parts (`title-parts.ts`): the part behind the name is the one used.
      if (target && !parts.has(target)) {
        const via = localNames(parseAst(read(target), { lang: target.endsWith('x') ? 'tsx' : 'ts' })).find((n) => n.local === local);
        if (via) target = m.resolveSpec(target, via.spec);
      }
      if (target && target !== part.file && parts.has(target)) part.uses.set(target, literalProps(ast, local));
    }
  }
  return parts;
}

const clean = (text) => text.replace(/["|]/g, "'").replace(/\s+/g, ' ');
const node = (part) => `${part.name}["${part.name} (${SINGULAR[part.level]})"]`;
const edge = (from, to, props) => `  ${from.name} -->${props.length ? `|"${clean(props.join(', '))}"|` : ''} ${to.name}`;
const byName = (a, b) => a.name.localeCompare(b.name);

/** The Mermaid flowchart of one part: the parts it uses on the left, the parts and pages that use it on the right. */
export function diagram(parts, file) {
  const self = parts.get(file);
  const uses = [...self.uses.keys()].map((f) => parts.get(f)).sort(byName);
  const users = [...parts.values()].filter((p) => p.uses.has(file)).sort(byName);
  const lines = ['flowchart LR', `  ${node(self)}:::self`];
  for (const p of uses) lines.push(`  ${node(p)}`, edge(p, self, self.uses.get(p.file)));
  for (const p of users) lines.push(`  ${node(p)}`, edge(self, p, p.uses.get(file)));
  lines.push('  classDef self stroke-width:3px');
  return lines.join('\n');
}

/** The Composition block of a page, generated. */
export const block = (chart) =>
  `${START}\n\nGenerated from the import tree (\`scripts/gen-composition.mjs\`): left the parts it uses, right the parts and pages that use it; an edge names the literal props passed.\n\n\`\`\`mermaid\n${chart}\n\`\`\`\n\n${END}`;

/** The page with its Composition block replaced, or added as a section after Preview. */
export function withBlock(mdx, chart) {
  const s = mdx.indexOf(START);
  const e = mdx.indexOf(END);
  if (s !== -1 && e > s) return mdx.slice(0, s) + block(chart) + mdx.slice(e + END.length);
  const at = mdx.indexOf('\n## Decisions & Information');
  if (at === -1) return mdx;
  return `${mdx.slice(0, at)}\n## Composition\n\n${block(chart)}\n${mdx.slice(at)}`;
}

/** The pages whose content differs from the generated one: `{ mdx, next }`. */
export function drift(app) {
  const parts = composition(app);
  const out = [];
  for (const part of [...parts.values()].filter((p) => COMPONENT_LEVELS.includes(p.level) || p.level === 'Pages')) {
    const mdx = part.file.replace(/\.tsx$/, '.mdx');
    if (!existsSync(mdx)) continue;
    const text = read(mdx);
    const next = withBlock(text, diagram(parts, part.file));
    if (next !== text) out.push({ mdx, next });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = resolve(import.meta.dirname, '..');
  const changed = drift(app);
  if (process.argv.includes('--check')) {
    for (const { mdx } of changed) console.error(`${mdx}: the composition diagram is not the generated one. Run node scripts/gen-composition.mjs.`);
    process.exitCode = changed.length ? 1 : 0;
  } else {
    for (const { mdx, next } of changed) writeFileSync(mdx, next);
    console.log(`gen-composition: ${changed.length} page(s) written`);
  }
}
