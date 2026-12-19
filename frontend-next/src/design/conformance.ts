// The predicates of the design conformance gate (`design.test.ts` runs them on the repository and on planted violations).
// Each takes source text and returns the problems, every one naming the file and the fix. Rule numbers: the atomic model
// plan, sec. 18 (R1-R6, R8, R9, R12-R17; R11 is `page-root` in scripts/lint-tiers.mjs).
import { parseAst } from 'vite';
import { VIEWPORTS } from '../lib/breakpoints';

// The parser's ESTree nodes (with TS nodes), read field by field.
type Node = any;

export const COMPONENT_AREAS = ['Layouts', 'Atoms', 'Molecules', 'Organisms'] as const;
/** The areas whose story exports follow the rules R1-R3 (Atoms keep their axes). */
export const EXPORT_AREAS = [...COMPONENT_AREAS, 'Pages'];
export const ATOM_EXPORTS = ['Default', 'Variants', 'Appearance', 'Sizes', 'States', 'Composition'];
const PREFIXES = ['var', 'state', 'interaction'];
const BANNED = ['Base', 'Generic', 'Enhanced', 'Wrapper', 'Custom', 'New', 'V2', 'Container', 'Component'];
const ITEM_ID = /\bbeans-[a-z0-9]{4}\b/;

function* walk(node: Node): Generator<Node> {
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
const unwrap = (n: Node): Node => (n?.type === 'TSSatisfiesExpression' || n?.type === 'TSAsExpression' ? unwrap(n.expression) : n);
const keyOf = (p: Node): string | undefined => p?.key?.name ?? p?.key?.value;
const propOf = (obj: Node, name: string): Node => obj?.properties?.find((p: Node) => p.type === 'Property' && keyOf(p) === name)?.value;
const pascal = (kebab: string) => kebab.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());
const baseName = (path: string) => path.split('/').at(-1)!.replace(/\.[^.]+$/, '');

export interface StoryExport {
  name: string;
  /** The object of the story, if it is an object literal. */
  value: Node;
}
export interface StoryFile {
  file: string;
  code: string;
  title: string | undefined;
  /** The object of `const meta = {...}` or `export default {...}`. */
  meta: Node;
  satisfiesMeta: boolean;
  exports: StoryExport[];
  ast: Node;
}

/** A story file, parsed. `file` is only for the messages. */
export function readStory(file: string, code: string): StoryFile {
  const ast = parseAst(code, { lang: 'tsx' }) as Node;
  let meta: Node;
  let satisfiesMeta = false;
  const exports: StoryExport[] = [];
  for (const s of ast.body) {
    if (s.type === 'ExportDefaultDeclaration' && unwrap(s.declaration).type === 'ObjectExpression') {
      meta = unwrap(s.declaration);
      satisfiesMeta = s.declaration.type === 'TSSatisfiesExpression';
    }
    const decl = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
    if (decl?.type !== 'VariableDeclaration') continue;
    for (const d of decl.declarations) {
      if (d.id?.name === 'meta') {
        meta = unwrap(d.init);
        satisfiesMeta = d.init?.type === 'TSSatisfiesExpression' && d.init.typeAnnotation?.typeName?.name === 'Meta';
      } else if (s.type === 'ExportNamedDeclaration') exports.push({ name: d.id.name, value: unwrap(d.init) });
    }
  }
  const title = propOf(meta, 'title');
  return { file, code, title: typeof title?.value === 'string' ? title.value : undefined, meta, satisfiesMeta, exports, ast };
}

const area = (story: StoryFile) => story.title?.split('/')[0] ?? '';
const partName = (story: StoryFile) => story.title?.split('/')[1] ?? '';

/**
 * R1-R3: an Atom shows its axis stories, `Default` first. A Layout, Molecule, Organism or Page shows `Default` first and
 * once, then `var<Name>`, `state<Name>`, `interaction<Name>` in this order; `<Name>` is PascalCase without digits, names a
 * subject (not `Default`, not the part itself), and an interaction proof has a `play`.
 */
export function exportProblems(story: StoryFile): string[] {
  if (!EXPORT_AREAS.includes(area(story))) return [];
  const { file } = story;
  const names = story.exports.map((e) => e.name);
  const problems: string[] = [];
  if (names[0] !== 'Default') problems.push(`${file}: the first story export is ${names[0] ?? 'missing'}. Export \`Default\` first: what the parent composes.`);
  if (area(story) === 'Atoms') {
    const order = names.map((n) => ATOM_EXPORTS.indexOf(n));
    if (order.includes(-1) || order.some((o, i) => i > 0 && o <= order[i - 1])) {
      problems.push(`${file}: the exports are [${names.join(', ')}]. An Atom uses ${ATOM_EXPORTS.join(', ')}, in this order.`);
    }
    return problems;
  }
  if (names.filter((n) => n === 'Default').length > 1) problems.push(`${file}: \`Default\` comes once.`);
  let last = -1;
  for (const { name, value } of story.exports) {
    if (name === 'Default') continue;
    const m = /^(var|state|interaction)(.*)$/.exec(name);
    const rest = m?.[2] ?? '';
    if (!m || !/^[A-Z][A-Za-z]*$/.test(rest)) {
      problems.push(`${file}: the export ${name} is no var<Name>, state<Name> or interaction<Name> (Name in PascalCase, no digit). Rename it.`);
      continue;
    }
    if (rest === 'Default' || rest === partName(story)) {
      problems.push(`${file}: ${name} does not name a subject. Name what the story changes from Default (stateItemExpanded, varIcons).`);
    }
    const rank = PREFIXES.indexOf(m[1]);
    if (rank < last) problems.push(`${file}: ${name} is out of order. Order the exports Default, var*, state*, interaction*.`);
    last = Math.max(last, rank);
    if (m[1] === 'interaction' && !propOf(value, 'play')) problems.push(`${file}: ${name} has no \`play\`. An interaction story proves its interaction in a play function.`);
  }
  return problems;
}

export interface RegisterRow {
  section: string;
  id: string;
  file: string;
  title: string;
  catalogue: string;
  status: string;
  line: number;
}

/** The rows of the component tables (Layouts, Atoms, Molecules, Organisms) of the register. */
export function registerRows(register: string): RegisterRow[] {
  const rows: RegisterRow[] = [];
  let section = '';
  register.split('\n').forEach((line, index) => {
    const heading = /^## (\w+)/.exec(line);
    if (heading) section = heading[1];
    if (!(COMPONENT_AREAS as readonly string[]).includes(section) || !line.startsWith('| `lif.')) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim().replace(/^`|`$/g, ''));
    const [id, file, title, catalogue, status] = cells.length === 5 ? cells : [cells[0], cells[1], cells[2], '', cells.at(-1)!];
    rows.push({ section, id, file, title, catalogue, status, line: index + 1 });
  });
  return rows;
}

export interface Files {
  exists: (path: string) => boolean;
  read: (path: string) => string;
}
/** A register path: relative to `src/components/` unless it starts with `src/`; returned relative to the app. */
const appPath = (path: string) => (path.startsWith('src/') ? path : `src/components/${path}`);

/**
 * R4-R6. R4: a component story has a row in the section of its area with its title and file; the name in the title is
 * the PascalCase file name, which the file exports. R5: an `active` row has its file, a story with its title and an MDX
 * page; a `retired` row's file is gone. R6: every row names its catalogue entry (`61` or `none`); no name holds a
 * banned word. `stories` are app-relative story files with their titles.
 */
export function registerProblems(register: string, stories: { file: string; title: string }[], files: Files): string[] {
  const where = 'src/design/register.mdx';
  const rows = registerRows(register);
  const problems: string[] = [];
  for (const { file, title } of stories) {
    const [level, name] = title.split('/');
    if (!(COMPONENT_AREAS as readonly string[]).includes(level)) continue;
    const planned = file.replace(/^src\/components\//, '').replace('.stories.tsx', '.tsx');
    if (!rows.some((r) => r.section === level && r.title === title && r.file === planned)) {
      problems.push(`${file}: no row under "## ${level}" in ${where} holds the title "${title}" and the file \`${planned}\`. Add the row (status \`draft\`) and commit it before the code.`);
    }
    const expected = pascal(baseName(planned));
    if (name !== expected) problems.push(`${file}: the title names ${name}, the file names ${expected}. The name is the PascalCase file name.`);
    const part = file.replace('.stories.tsx', '.tsx');
    if (files.exists(part) && !new RegExp(`export (?:function|const) ${expected}\\b|export \\{[^}]*\\b${expected}\\b`).test(files.read(part))) {
      problems.push(`${part}: it does not export ${expected}. Export the part under the name of its file.`);
    }
  }
  for (const row of rows) {
    const at = `${where}:${row.line}`;
    const part = appPath(row.file);
    const story = part.replace(/\.tsx$/, '.stories.tsx');
    if (row.status === 'active') {
      if (!files.exists(part)) problems.push(`${at}: ${row.id} is active, but ${part} is missing. Add it or set the status.`);
      else if (!files.exists(story) || !files.read(story).includes(`title: '${row.title}'`)) problems.push(`${at}: ${row.id} is active, but ${story} with the title "${row.title}" is missing.`);
      else if (!files.exists(part.replace(/\.tsx$/, '.mdx'))) problems.push(`${at}: ${row.id} is active, but ${part.replace(/\.tsx$/, '.mdx')} is missing. Add the docs page.`);
    }
    if (row.status === 'retired' && files.exists(part)) problems.push(`${at}: ${row.id} is retired, but ${part} still exists. Delete it or set the status.`);
    if (!/^(\d+|none)$/.test(row.catalogue)) problems.push(`${at}: ${row.id} has no catalogue entry in the \`#\` column. Write the catalogue number (\`61\`) or \`none\`.`);
    const words = (row.title.split('/')[1] ?? '').match(/[A-Z][a-z0-9]*|V2/g) ?? [];
    const banned = words.find((w) => BANNED.includes(w));
    if (banned) problems.push(`${at}: the name ${row.title} holds "${banned}". Use the catalogue name, without ${BANNED.join(', ')}.`);
  }
  return problems;
}

const noFences = (text: string) => text.replace(/```[\s\S]*?```/g, '');
/** The parts of `text` under each heading of `level` (2 for `##`), in order; text before the first heading is dropped. */
const split = (text: string, level: number): { title: string; body: string }[] => {
  const marker = new RegExp(`^${'#'.repeat(level)} (.+?)\\s*$`, 'gm');
  const heads = [...text.matchAll(marker)];
  return heads.map((m, i) => ({ title: m[1], body: text.slice(m.index! + m[0].length, heads[i + 1]?.index ?? text.length) }));
};
const canvases = (text: string) => [...text.matchAll(/<Canvas\s+of=\{Stories\.(\w+)\}/g)].map((m) => m[1]);

/** The H2 sections of a part Docs page, in order. */
export const PART_SECTIONS = ['Purpose', 'Preview', 'Composition', 'Decisions & Information', 'Variants', 'States', 'Accessibility', 'Properties'];
/** The H2 sections of a page Docs page (plan sec. 20.1): no Variants (every story of a page is a state of it), URL and data for Properties. */
export const PAGE_SECTIONS = ['Purpose', 'Preview', 'Composition', 'Decisions & Information', 'States', 'Accessibility', 'URL and data'];
const STORY_HEADINGS = ['Purpose', 'Preview', 'Decisions & Information'];

/** Where each story of a part goes on its Docs page: var (Atoms: the axis stories) under Variants, state under States, interaction under Accessibility. A page shows its var and state stories under States. */
export function placeOf(level: string, story: string): 'Preview' | 'Variants' | 'States' | 'Accessibility' | null {
  if (story === 'Default') return 'Preview';
  if (level === 'Pages' && (story.startsWith('var') || story.startsWith('state'))) return 'States';
  if (level === 'Atoms') return story === 'States' ? 'States' : ATOM_EXPORTS.includes(story) ? 'Variants' : null;
  if (story.startsWith('var')) return 'Variants';
  if (story.startsWith('state')) return 'States';
  if (story.startsWith('interaction')) return 'Accessibility';
  return null;
}

/**
 * R12. Every MDX: a story import has no file extension, and every `of={S.X}` names an export of the imported story file.
 * A part Docs page (`part`: the level and the story exports of the story beside it) imports `./<name>.stories` and binds
 * `<Meta of>`. Its H2 sections are PART_SECTIONS in order. Preview holds `<Canvas of>` and `<Controls of>` of Default;
 * Composition holds the generated diagram between the AUTOGEN markers (scripts/gen-composition.mjs keeps it current);
 * each var and state story (Atoms: the axis stories) shows once, in its section, in a `### <Name>` block with the
 * headings `#### Purpose`, `#### Preview` (holding the Canvas), `#### Decisions & Information`; a section without such
 * stories says "None."; each interaction story shows once under Accessibility; Properties holds `<ArgTypes of>` of
 * Default. A page Docs page (`part.level` `Pages`) has PAGE_SECTIONS: Preview holds the Canvas of Default only (a page has no
 * props), its var and state stories go under States, and URL and data take the place of Properties. `exportsOf` answers with
 * the export names of an imported story file (the specifier as written), or null.
 */
export function mdxProblems(file: string, mdx: string, part: { level: string; exports: string[] } | null, exportsOf: (spec: string) => string[] | null): string[] {
  const problems: string[] = [];
  const imports = new Map<string, string>();
  for (const m of mdx.matchAll(/^import \* as (\w+) from '([^']+\.stories[^']*)';/gm)) {
    imports.set(m[1], m[2]);
    if (/\.(tsx?|jsx?)$/.test(m[2])) problems.push(`${file}: import '${m[2]}' without the file extension.`);
  }
  for (const m of mdx.matchAll(/\bof=\{(\w+)\.(\w+)\}/g)) {
    const spec = imports.get(m[1]);
    if (!spec) continue;
    const names = exportsOf(spec);
    if (!names) problems.push(`${file}: '${spec}' is not there. Import the story file beside the page.`);
    else if (!names.includes(m[2])) problems.push(`${file}: of={${m[1]}.${m[2]}} names no export of '${spec}' (${names.join(', ')}).`);
  }
  if (!part) return problems;
  const own = `./${baseName(file)}.stories`;
  if (![...imports.values()].includes(own)) problems.push(`${file}: import * as Stories from '${own}'; the page documents the story beside it.`);
  if (!/<Meta\s+of=\{/.test(mdx)) problems.push(`${file}: no \`<Meta of={...} />\`. Bind the page to its stories.`);
  const text = noFences(mdx);
  const sections = split(text, 2);
  const titles = sections.map((s) => s.title);
  const page = part.level === 'Pages';
  const order = page ? PAGE_SECTIONS : PART_SECTIONS;
  if (titles.join('|') !== order.join('|')) {
    problems.push(`${file}: the H2 sections are [${titles.join(', ')}]. Use exactly [${order.join(', ')}], in this order.`);
    return problems;
  }
  const body = (title: string) => sections.find((s) => s.title === title)!.body;
  if (page ? !body('Preview').includes('<Canvas of={Stories.Default} />') : !body('Preview').includes('<Canvas of={Stories.Default} />') || !body('Preview').includes('<Controls of={Stories.Default} />')) {
    problems.push(`${file}: Preview needs \`<Canvas of={Stories.Default} />\`${page ? '' : ' and \`<Controls of={Stories.Default} />\`'}.`);
  }
  if (!body('Composition').includes('{/* AUTOGEN:composition START */}') || !body('Composition').includes('{/* AUTOGEN:composition END */}')) {
    problems.push(`${file}: Composition holds no generated diagram. Run node scripts/gen-composition.mjs.`);
  }
  if (!page && !body('Properties').includes('<ArgTypes of={Stories.Default} />')) problems.push(`${file}: Properties needs \`<ArgTypes of={Stories.Default} />\`; the props are documented by JSDoc in the part's file.`);
  const all = canvases(text);
  for (const story of part.exports) {
    const place = placeOf(part.level, story);
    if (!place) continue;
    const count = all.filter((n) => n === story).length;
    if (count !== 1) problems.push(`${file}: <Canvas of={Stories.${story}} /> appears ${count} times. Show each story once, under ${place}.`);
    if (!canvases(body(place)).includes(story)) {
      problems.push(`${file}: ${story} is not shown under ${place}. Embed it there with <Canvas of={Stories.${story}} />.`);
      continue;
    }
    if (place !== 'Variants' && place !== 'States') continue;
    const block = split(body(place), 3).find((b) => canvases(b.body).includes(story));
    const h4 = block ? split(block.body, 4) : [];
    if (!block || h4.map((h) => h.title).join('|') !== STORY_HEADINGS.join('|') || !canvases(h4[1].body).includes(story)) {
      problems.push(`${file}: ${story} under ${place} needs its own \`### <Name>\` block with #### ${STORY_HEADINGS.join(', #### ')}, and the Canvas under #### Preview.`);
    }
  }
  for (const place of page ? (['States'] as const) : (['Variants', 'States'] as const)) {
    if (!part.exports.some((s) => placeOf(part.level, s) === place) && !/^None\.$/m.test(body(place))) {
      problems.push(`${file}: ${place} has no story; write the line "None." there.`);
    }
  }
  return problems;
}

/** The story objects of a file: the meta and each exported story. */
const storyObjects = (story: StoryFile): { where: string; value: Node }[] => [
  { where: 'meta', value: story.meta },
  ...story.exports.map((e) => ({ where: e.name, value: e.value }))
];
const lineOf = (code: string, start: number) => code.slice(0, start).split('\n').length;

/**
 * R7, R9, R13, R15-R17 on one story file. R7: a story sets no `parameters.viewport`; it picks a preset only through
 * `globals.viewport.value` (a key of VIEWPORTS). R13: a component story has `component:` and `satisfies Meta`, and no `autodocs` tag. R15: an `on<Name>`
 * arg is a `fn()` call; no `action` in `argTypes`. R16: an anonymous `render` calls no hook. R9/R17: no story sets
 * `a11y.test` or `a11y.disable`; an axe rule turns off only in a story (not in the meta), with a comment line right above
 * its `parameters` naming the lif item that fixes the cause.
 */
export function storyFormProblems(story: StoryFile): string[] {
  const { file, code } = story;
  const problems: string[] = [];
  if ((COMPONENT_AREAS as readonly string[]).includes(area(story))) {
    if (!propOf(story.meta, 'component')) problems.push(`${file}: the meta has no \`component:\`. Name the part the stories show.`);
    if (!story.satisfiesMeta) problems.push(`${file}: write \`const meta = { ... } satisfies Meta<typeof Part>\`.`);
    if (propOf(story.meta, 'tags')?.elements?.some((e: Node) => e.value === 'autodocs')) problems.push(`${file}: drop the \`autodocs\` tag; the Docs page is the MDX beside the story.`);
  }
  const lines = code.split('\n');
  for (const { where, value } of storyObjects(story)) {
    for (const p of propOf(value, 'args')?.properties ?? []) {
      const key = keyOf(p);
      if (key && /^on[A-Z]/.test(key) && !(p.value?.type === 'CallExpression' && p.value.callee?.name === 'fn')) {
        problems.push(`${file}:${lineOf(code, p.start)}: the arg ${key} of ${where} is no \`fn()\`. Pass callbacks as \`fn()\` from storybook/test.`);
      }
    }
    const argTypes = propOf(value, 'argTypes');
    if (argTypes) for (const n of walk(argTypes)) if (n.type === 'Property' && keyOf(n) === 'action') problems.push(`${file}:${lineOf(code, n.start)}: \`action\` in argTypes of ${where}. Pass the callback as an \`fn()\` arg.`);
    const render = propOf(value, 'render');
    if ((render?.type === 'ArrowFunctionExpression' || (render?.type === 'FunctionExpression' && !render.id)) && [...walk(render.body)].some((n) => n.type === 'CallExpression' && /^use[A-Z]/.test(n.callee?.name ?? ''))) {
      problems.push(`${file}:${lineOf(code, render.start)}: the anonymous render of ${where} calls a hook. Give it a name (\`render: function Stateful(args) {...}\`) or move it into a component.`);
    }
    if (propOf(propOf(value, 'parameters'), 'viewport')) problems.push(`${file}: ${where} sets parameters.viewport. The presets live in preview.tsx; a story picks one with \`globals: { viewport: { value: 'phone' } }\`.`);
    const viewport = propOf(propOf(value, 'globals'), 'viewport');
    if (viewport) {
      const name = propOf(viewport, 'value')?.value;
      const extra = viewport.properties.map(keyOf).filter((k: string) => k !== 'value' && k !== 'isRotated');
      if (!(name in VIEWPORTS) || extra.length) problems.push(`${file}: ${where} sets globals.viewport to something else than a preset. Use value ${Object.keys(VIEWPORTS).join(', ')} (src/lib/breakpoints.ts), no sizes.`);
    }
    const parameters = value?.properties?.find((p: Node) => keyOf(p) === 'parameters');
    const a11y = propOf(parameters?.value, 'a11y');
    if (!a11y) continue;
    for (const key of ['test', 'disable']) if (propOf(a11y, key)) problems.push(`${file}: ${where} sets a11y.${key}. Every story runs axe with test: 'error' (preview.tsx).`);
    const off = [...walk(a11y)].some((n) => n.type === 'Property' && keyOf(n) === 'enabled' && n.value?.value === false);
    if (!off) continue;
    if (where === 'meta') problems.push(`${file}: the meta turns an axe rule off. Turn it off only in the one story that needs it.`);
    const above = lines[lineOf(code, parameters.start) - 2]?.trim() ?? '';
    if (!above.startsWith('//') || !ITEM_ID.test(above)) problems.push(`${file}: ${where} turns an axe rule off without a comment line right above its parameters that names the lif item fixing the cause (beans-xxxx).`);
  }
  return problems;
}

/**
 * R7, R8 and R9 on `.storybook/preview.tsx`: the viewport tool offers VIEWPORTS (`parameters.viewport.options`) and no
 * `viewport` global type; axe fails a story (`a11y: { test: 'error' }`); the decorators hold `withApp`.
 */
export function previewProblems(code: string): string[] {
  const problems: string[] = [];
  const where = '.storybook/preview.tsx';
  const ast = parseAst(code, { lang: 'tsx' }) as Node;
  const preview = [...walk(ast)].find((n) => n.type === 'VariableDeclarator' && n.id?.name === 'preview');
  const object = unwrap(preview?.init);
  if (propOf(propOf(propOf(object, 'parameters'), 'a11y'), 'test')?.value !== 'error') problems.push(`${where}: keep \`parameters.a11y.test: 'error'\`; an axe violation fails the story.`);
  if (propOf(propOf(propOf(object, 'parameters'), 'viewport'), 'options')?.name !== 'VIEWPORTS') problems.push(`${where}: set \`parameters.viewport.options: VIEWPORTS\` (src/lib/breakpoints.ts), so every story offers Phone, Tablet and Desktop.`);
  if (propOf(propOf(object, 'globalTypes'), 'viewport')) problems.push(`${where}: no \`viewport\` global type; Storybook's viewport tool owns that global.`);
  if (!propOf(object, 'decorators')?.elements?.some((e: Node) => e.name === 'withApp')) problems.push(`${where}: the decorators lack \`withApp\`, which gives a Pages story the router, the client and the stores.`);
  return problems;
}

/** The storySort order of `.storybook/preview.tsx`: each area with the order of its children (empty when none is given). */
export function storySortOrder(previewCode: string): { area: string; children: string[] }[] {
  const ast = parseAst(previewCode, { lang: 'tsx' }) as Node;
  const sort = [...walk(ast)].find((n) => n.type === 'Property' && keyOf(n) === 'storySort');
  const order = propOf(unwrap(sort?.value), 'order');
  const out: { area: string; children: string[] }[] = [];
  for (const e of order?.elements ?? []) {
    if (typeof e.value === 'string') out.push({ area: e.value, children: [] });
    else if (e.type === 'ArrayExpression' && out.length) out.at(-1)!.children = e.elements.map((c: Node) => c.value);
  }
  return out;
}

/** In every area that has an Overview page, the Overview is the first sidebar entry: `['Overview', '*']` follows the area in storySort. */
export function overviewFirstProblems(order: { area: string; children: string[] }[], overviewAreas: string[]): string[] {
  return overviewAreas
    .filter((area) => order.find((o) => o.area === area)?.children.join('|') !== 'Overview|*')
    .map((area) => `.storybook/preview.tsx: storySort lists no ['Overview', '*'] right after '${area}'. Its Overview page comes first in the sidebar.`);
}

/** R8: a Pages story gets the app from the `withApp` decorator (`parameters.app`); it builds no router, client or decorator itself. */
export function pageStoryProblems(story: StoryFile): string[] {
  if (area(story) !== 'Pages') return [];
  const { file } = story;
  const problems: string[] = [];
  if (!propOf(propOf(story.meta, 'parameters'), 'app')) problems.push(`${file}: the meta has no \`parameters.app\` ({ url, rows }). The withApp decorator renders the page from it.`);
  for (const { where, value } of storyObjects(story)) if (propOf(value, 'decorators')) problems.push(`${file}: ${where} has decorators. A Pages story uses the global withApp decorator only.`);
  const used = new Set([...walk(story.ast)].flatMap((n) => (n.type === 'Identifier' || n.type === 'JSXIdentifier' ? [n.name] : [])));
  for (const name of ['Provider', 'RouterProvider', 'createRouter']) if (used.has(name)) problems.push(`${file}: it uses ${name}. The withApp decorator owns the router and the client; set \`parameters.app\`.`);
  return problems;
}

/** Imported types that are never a literal union; their props need no note. */
const NOT_UNIONS = new Set(['ReactNode', 'ReactElement', 'Glyph', 'Row', 'Column', 'DataViewState', 'ItemRowFragment', 'ReadonlySet', 'Set', 'Array', 'ReadonlyArray', 'Record', 'HTMLElement', 'Ref', 'RefObject']);

/** The literal options of a prop type (inline string or number unions, `keyof typeof LOCAL`), or null when it is none. */
function optionsOf(type: Node, ast: Node): number | null {
  if (type?.type === 'TSUnionType') {
    const literals = type.types.filter((t: Node) => t.type === 'TSLiteralType' && ['string', 'number'].includes(typeof t.literal?.value));
    return literals.length >= 2 ? literals.length : null;
  }
  if (type?.type === 'TSTypeReference' && type.typeName?.type === 'Identifier') {
    const alias = [...walk(ast)].find((n) => n.type === 'TSTypeAliasDeclaration' && n.id.name === type.typeName.name);
    return alias ? optionsOf(alias.typeAnnotation, ast) : null;
  }
  if (type?.type === 'TSTypeOperator' && type.operator === 'keyof' && type.typeAnnotation?.type === 'TSTypeQuery') {
    const name = type.typeAnnotation.exprName?.name;
    const decl = [...walk(ast)].find((n) => n.type === 'VariableDeclarator' && n.id?.name === name);
    const object = unwrap(decl?.init);
    return object?.type === 'ObjectExpression' ? object.properties.length : null;
  }
  return null;
}

/** The props (name, type node, member node) of a local props type, through intersections, unions and local aliases. */
function propsOf(type: Node, ast: Node, seen = new Set<string>()): { name: string; type: Node; node: Node }[] {
  if (!type) return [];
  if (type.type === 'TSTypeLiteral') return type.members.filter((m: Node) => m.type === 'TSPropertySignature').map((m: Node) => ({ name: keyOf(m)!, type: m.typeAnnotation?.typeAnnotation, node: m }));
  if (type.type === 'TSIntersectionType' || type.type === 'TSUnionType') return type.types.flatMap((t: Node) => propsOf(t, ast, seen));
  if (type.type === 'TSTypeReference' && type.typeName?.type === 'Identifier' && !seen.has(type.typeName.name)) {
    const name = type.typeName.name;
    seen.add(name);
    for (const n of walk(ast)) {
      if (n.type === 'TSTypeAliasDeclaration' && n.id.name === name) return propsOf(n.typeAnnotation, ast, seen);
      if (n.type === 'TSInterfaceDeclaration' && n.id.name === name) return propsOf({ type: 'TSTypeLiteral', members: n.body.body }, ast, seen);
    }
  }
  return [];
}

/** The parsed part file and the props its function declares in a local type (empty when the type is not visible). */
function partProps(partCode: string, part: string) {
  const ast = parseAst(partCode, { lang: 'tsx' }) as Node;
  const decl = [...walk(ast)].find((n) => (n.type === 'FunctionDeclaration' && n.id?.name === part) || (n.type === 'VariableDeclarator' && n.id?.name === part));
  const fn = decl?.type === 'VariableDeclarator' ? decl.init : decl;
  const param = fn?.params?.[0];
  return { ast, param, props: propsOf(param?.typeAnnotation?.typeAnnotation, ast) };
}

/**
 * The prop documentation of a part lives in JSDoc on its props type, not in the MDX: every prop the check can see has a
 * `/** ... *\/` comment right above it. A part whose parameter type the parser cannot see (imported, generic) fails with that reason.
 */
export function propDocProblems(file: string, partCode: string, part: string): string[] {
  const { param, props } = partProps(partCode, part);
  if (!param) return [];
  if (props.length === 0) return [`${file}: the props type of ${part} is not visible to the check (it is imported or built from generics). Declare the props as a local type or interface with a JSDoc comment on each prop.`];
  return props
    .filter(({ node }) => !/\/\*\*[^]*?\*\/\s*$/.test(partCode.slice(Math.max(0, partCode.lastIndexOf('/**', node.start)), node.start)) || !partCode.slice(0, node.start).trimEnd().endsWith('*/'))
    .map(({ name, node }) => `${file}:${lineOf(partCode, node.start)}: the prop ${name} of ${part} has no JSDoc. Document it with /** ... */ right above it; the Properties table shows it.`);
}

/**
 * R14: a prop of the part typed as a literal union (inline, or `keyof typeof` a local object) has `argTypes.<prop>.options`
 * in the story meta, with `control: 'radio'` up to five options and `'select'` from six. A local alias is followed; an
 * imported type is not resolved: its prop goes to `unchecked` (`Part.prop (Type)`), a note, no failure.
 */
export function argTypeProblems(story: StoryFile, partCode: string, part: string, unchecked: string[] = []): string[] {
  const { ast, props } = partProps(partCode, part);
  const argTypes = propOf(story.meta, 'argTypes');
  const problems: string[] = [];
  const local = new Set([...walk(ast)].flatMap((n) => (n.type === 'TSTypeAliasDeclaration' || n.type === 'TSInterfaceDeclaration' ? [n.id.name] : [])));
  for (const { name, type } of props) {
    const count = optionsOf(type, ast);
    const ref = type?.type === 'TSTypeReference' && type.typeName?.type === 'Identifier' ? type.typeName.name : null;
    if (count === null && ref && !local.has(ref) && !NOT_UNIONS.has(ref)) unchecked.push(`${part}.${name} (${ref})`);
    if (count === null) continue;
    const entry = propOf(argTypes, name);
    const control = propOf(entry, 'control')?.value;
    const want = count <= 5 ? 'radio' : 'select';
    if (!propOf(entry, 'options') || control !== want) {
      problems.push(`${story.file}: the prop ${name} of ${part} takes ${count} values. Add \`argTypes: { ${name}: { control: '${want}', options: [...] } }\` to the meta.`);
    }
  }
  return problems;
}
