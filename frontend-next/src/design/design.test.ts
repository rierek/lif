import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { baselineReference } from '../../scripts/lint-tiers.mjs';
import {
  argTypeProblems,
  COMPONENT_AREAS,
  EXPORT_AREAS,
  exportProblems,
  type Files,
  PAGE_SECTIONS,
  PART_SECTIONS,
  propDocProblems,
  mdxProblems,
  pageStoryProblems,
  previewProblems,
  readStory,
  registerProblems,
  registerRows,
  storyFormProblems,
  storySortOrder,
  overviewFirstProblems,
  type StoryFile
} from './conformance';

// The conformance gate of the design docs: DESIGN.md, the conventions and the Storybook areas stay in the form the docs promise.
// Every rule names the file and the fix.

const app = resolve(__dirname, '..', '..');
const root = resolve(app, '..');
const src = join(app, 'src');
// Paths with `/` on Windows too, as the register, the rules and the messages write them.
const posix = (from: string, path: string) => relative(from, path).split(sep).join('/');
const rel = (path: string) => posix(root, path);
const read = (path: string) => readFileSync(path, 'utf8');
const files = (dir: string, suffix: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter((e) => e.isFile() && e.name.endsWith(suffix))
        .map((e) => join(e.parentPath, e.name))
    : [];

const fail = (problems: string[]) => {
  if (problems.length) throw new Error(`\n${problems.join('\n')}`);
};

const stories = files(src, '.stories.tsx').map((file) => {
  const text = read(file);
  return { file, text, title: /(?:\bmeta\b[^=\n]*=|export default)\s*\{\s*title:\s*(['"`])([^'"`]+)\1/.exec(text)?.[2] };
});

const sortOrder = storySortOrder(read(join(app, '.storybook', 'preview.tsx')));
const areas = sortOrder.map((o) => o.area);

it('reads the story areas from .storybook/preview.tsx', () => {
  expect(areas, 'frontend-next/.storybook/preview.tsx: keep `storySort: { order: [...] }` a literal list of quoted areas').not.toEqual([]);
});

it('starts every story title and every MDX title with a story area', () => {
  const problems: string[] = [];
  const check = (file: string, title: string) => {
    if (!areas.includes(title.split('/')[0])) {
      problems.push(`${rel(file)}: the title "${title}" does not start with an area (${areas.join(', ')}). Rename it to "<area>/<name>".`);
    }
  };
  for (const { file, title } of stories) {
    if (title) check(file, title);
    else problems.push(`${rel(file)}: no literal \`title\` found in the story meta. Write \`const meta = { title: '<area>/<name>', ... }\`.`);
  }
  for (const file of files(src, '.mdx')) {
    for (const m of read(file).matchAll(/<Meta\b[^>]*\btitle="([^"]+)"/g)) check(file, m[1]);
  }
  fail(problems);
});

// Today's misses of the component docs rules, frozen; the list only shrinks, also against its reference (the file at
// the merge base with the integration line, else as the first commit that added it wrote it).
const baselinePath = join(src, 'design', 'design-baseline.json');
const baseline: string[] = JSON.parse(read(baselinePath));
const reference: string[] | null = baselineReference('frontend-next/src/design/design-baseline.json', app);

it('keeps the docs baseline within its reference', (context) => {
  if (!reference) {
    console.warn('design-baseline: note: git or the reference of the baseline is unavailable; the hand-raise check is skipped.');
    context.skip();
  }
  const added = baseline.filter((key) => !reference!.includes(key));
  expect(added, `${rel(baselinePath)}: entries added over its reference. The baseline only shrinks; fix the miss instead.`).toEqual([]);
});

/** Fails on a miss not in the baseline and on a baseline entry of this kind that is fixed. */
const ratchet = (kind: string, misses: Map<string, string[]>) => {
  const problems: string[] = [];
  for (const [key, list] of misses) if (!baseline.includes(key)) problems.push(...list);
  for (const key of baseline.filter((k) => k.startsWith(`${kind}:`))) {
    if (!misses.has(key)) problems.push(`${rel(baselinePath)}: "${key}" is fixed. Remove it from the baseline.`);
  }
  fail(problems);
};
const h2 = (text: string) => [...text.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);

// The conformance rules (src/design/conformance.ts) on the repository: each sweep must find something to check.
const appFiles: Files = { exists: (path) => existsSync(join(app, path)), read: (path) => read(join(app, path)) };
const parsed = stories.filter((s) => s.title).map((s) => readStory(posix(app, s.file), s.text));
const areaOf = (story: StoryFile) => story.title!.split('/')[0];
const isComponent = (story: StoryFile) => (COMPONENT_AREAS as readonly string[]).includes(areaOf(story));
/** A part or a page: both have a Docs page beside their story (plan sec. 20.1). */
const isDocumented = (story: StoryFile) => isComponent(story) || areaOf(story) === 'Pages';
const register = read(join(src, 'design', 'register.mdx'));

it('R1-R3: names the story exports after the axes of the level, Default first', () => {
  const swept = parsed.filter((s) => EXPORT_AREAS.includes(areaOf(s)));
  expect(swept.length).toBeGreaterThan(0);
  fail(swept.flatMap(exportProblems));
});

it('R4-R6: keeps the register and the component files in step, with a catalogue entry per row', () => {
  expect(registerRows(register).length).toBeGreaterThan(0);
  fail(registerProblems(register, parsed.filter(isComponent).map((s) => ({ file: s.file, title: s.title! })), appFiles));
});

it('R12: binds every MDX page to existing story exports; a part Docs page follows the part page structure', () => {
  const mdx = files(src, '.mdx');
  expect(mdx.length).toBeGreaterThan(0);
  const problems: string[] = [];
  for (const file of mdx) {
    const story = parsed.find((s) => join(app, s.file) === file.replace(/\.mdx$/, '.stories.tsx'));
    const exportsOf = (spec: string) => {
      const target = `${resolve(dirname(file), spec)}.tsx`;
      return existsSync(target) ? readStory(posix(app, target), read(target)).exports.map((e) => e.name) : null;
    };
    const part = story && isDocumented(story) ? { level: areaOf(story), exports: story.exports.map((e) => e.name) } : null;
    problems.push(...mdxProblems(posix(app, file), read(file), part, exportsOf));
  }
  for (const story of parsed.filter(isDocumented)) {
    if (!existsSync(join(app, story.file.replace('.stories.tsx', '.mdx')))) problems.push(`${story.file}: no MDX page beside it. Add ${story.file.replace('.stories.tsx', '.mdx')}.`);
  }
  fail(problems);
});

it('puts the Overview first in every area that has one', () => {
  const overviewAreas = files(src, '.mdx').flatMap((file) => [...read(file).matchAll(/<Meta\s+title="([^"]+)\/Overview"\s*\/>/g)].map((m) => m[1]));
  expect(overviewAreas.length).toBeGreaterThan(0);
  fail(overviewFirstProblems(sortOrder, overviewAreas));
});

it('gives every component area an Overview', () => {
  const misses = new Map<string, string[]>();
  const overviews = files(src, '.mdx').flatMap((file) => [...read(file).matchAll(/<Meta\s+title="([^"]+)\/Overview"\s*\/>/g)].map((m) => m[1]));
  for (const area of new Set(parsed.filter(isComponent).map(areaOf))) {
    if (!overviews.includes(area)) misses.set(`overview:${area}`, [`${area}: no Overview page. Add an MDX with \`<Meta title="${area}/Overview" />\` (no \`of=\`) that introduces the level.`]);
  }
  ratchet('overview', misses);
});

it('R7, R9, R13, R15-R17: keeps the CSF form, fn() callbacks, named hook renders and axe on every story', () => {
  expect(parsed.length).toBeGreaterThan(0);
  fail(parsed.flatMap(storyFormProblems));
});

it('R7, R8, R9: preview offers the viewport presets, runs axe as an error and gives the Pages stories the app; a Pages story builds no app itself', () => {
  const pages = parsed.filter((s) => areaOf(s) === 'Pages');
  expect(pages.length).toBeGreaterThan(0);
  fail([...previewProblems(read(join(app, '.storybook', 'preview.tsx'))), ...pages.flatMap(pageStoryProblems)]);
});

it('documents every prop of a part with JSDoc', () => {
  const swept = parsed.filter((s) => isComponent(s) && existsSync(join(app, s.file.replace('.stories.tsx', '.tsx'))));
  expect(swept.length).toBeGreaterThan(0);
  fail(swept.flatMap((s) => propDocProblems(s.file.replace('.stories.tsx', '.tsx'), read(join(app, s.file.replace('.stories.tsx', '.tsx'))), s.title!.split('/')[1])));
});

it('compiles MDX with remark-gfm, so tables render as tables', () => {
  expect(read(join(app, '.storybook', 'main.ts')), '.storybook/main.ts: pass remark-gfm to addon-docs (mdxCompileOptions.remarkPlugins); without it an MDX table renders as raw text').toMatch(/remarkPlugins:\s*\[remarkGfm\]/);
});

it('R14: gives every literal-union prop of a part its argTypes options and control', () => {
  const swept = parsed.filter((s) => isComponent(s) && existsSync(join(app, s.file.replace('.stories.tsx', '.tsx'))));
  expect(swept.length).toBeGreaterThan(0);
  const unchecked: string[] = [];
  const problems = swept.flatMap((s) => argTypeProblems(s, read(join(app, s.file.replace('.stories.tsx', '.tsx'))), s.title!.split('/')[1], unchecked));
  if (unchecked.length) console.info(`R14 note: props typed by an imported type, not checked for literal options: ${unchecked.join(', ')}`);
  fail(problems);
});

// R22: every rule above fails on a planted violation and passes on its fixed form.
describe('planted violations', () => {
  const story = (title: string, body: string, meta = "component: X") =>
    readStory('fixture.stories.tsx', `const meta = { title: '${title}', ${meta} } satisfies Meta<typeof X>;\nexport default meta;\n${body}`);
  const exports = (title: string, names: string[], play = true) =>
    exportProblems(story(title, names.map((n) => `export const ${n}: Story = { ${play ? 'play: async () => {}' : 'args: {}'} };`).join('\n')));

  it('R1-R3', () => {
    expect(exports('Organisms/ItemRow', ['Default', 'varList', 'stateCurrent', 'interactionMenu'])).toEqual([]);
    expect(exports('Pages/Items', ['Default', 'stateItemPreview', 'stateItemExpanded'])).toEqual([]);
    expect(exports('Atoms/Button', ['Default', 'Variants', 'Sizes'])).toEqual([]);
    expect(exports('Molecules/Badge', ['varOutline', 'Default']).join()).toMatch(/first story export is varOutline/);
    expect(exports('Molecules/Badge', ['varOutline']).join()).toMatch(/Export `Default` first/);
    for (const dropped of ['Main', 'Variant_Outline', 'State_Empty']) expect(exports('Molecules/Chip', ['Default', dropped]).join()).toMatch(/no var<Name>/);
    for (const bad of ['state', 'varoutline', 'varSize2']) expect(exports('Molecules/Chip', ['Default', bad]).join()).toMatch(/no var<Name>/);
    for (const bad of ['varItemRow', 'stateDefault']) expect(exports('Organisms/ItemRow', ['Default', bad]).join()).toMatch(/does not name a subject/);
    expect(exports('Molecules/Chip', ['Default', 'stateEmpty', 'varOutline']).join()).toMatch(/out of order/);
    expect(exports('Molecules/Chip', ['Default', 'interactionRemove'], false).join()).toMatch(/has no `play`/);
    expect(exports('Atoms/Button', ['Default', 'varIcon']).join()).toMatch(/An Atom uses/);
  });

  it('R4-R6', () => {
    const row = (file: string, title: string, catalogue: string, status: string) => `| \`lif.molecule.x\` | \`${file}\` | \`${title}\` | ${catalogue} | ${status} |`;
    const reg = (...rows: string[]) => `## Molecules\n\n| ID | File | Story title | # | Status |\n| - | - | - | - | - |\n${rows.join('\n')}\n`;
    const fs = (map: Record<string, string>): Files => ({ exists: (p) => p in map, read: (p) => map[p] });
    const ok = fs({ 'src/components/ui/chip.tsx': 'export function Chip() {}', 'src/components/ui/chip.stories.tsx': "title: 'Molecules/Chip'", 'src/components/ui/chip.mdx': '' });
    const chip = [{ file: 'src/components/ui/chip.stories.tsx', title: 'Molecules/Chip' }];
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Chip', '71', 'active')), chip, ok)).toEqual([]);
    expect(registerProblems(reg(), chip, ok).join()).toMatch(/no row under "## Molecules"/);
    expect(registerProblems(`## Atoms\n\n${row('ui/chip.tsx', 'Molecules/Chip', '71', 'active').replace('molecule', 'atom')}`, chip, ok).join()).toMatch(/no row under "## Molecules"/);
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Tag', '71', 'draft')), [{ ...chip[0], title: 'Molecules/Tag' }], ok).join()).toMatch(/the file names Chip/);
    const noExport = fs({ 'src/components/ui/chip.tsx': 'export function Tag() {}' });
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Chip', '71', 'draft')), chip, noExport).join()).toMatch(/does not export Chip/);
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Chip', '71', 'active')), [], fs({ 'src/components/ui/chip.tsx': '' })).join()).toMatch(/with the title "Molecules\/Chip" is missing/);
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Chip', '71', 'retired')), [], ok).join()).toMatch(/is retired, but/);
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/Chip', '', 'draft')), [], ok).join()).toMatch(/no catalogue entry/);
    expect(registerProblems(reg(row('ui/chip.tsx', 'Molecules/CustomChip', 'none', 'draft')), [], ok).join()).toMatch(/holds "Custom"/);
  });

  it('R12', () => {
    const exportsOf = (spec: string) => (spec === './chip.stories' ? ['Default', 'varOutline', 'stateEmpty', 'interactionRemove'] : null);
    const part = { level: 'Molecules', exports: ['Default', 'varOutline', 'stateEmpty', 'interactionRemove'] };
    const block = (name: string, story: string) => `### ${name}\n\n#### Purpose\n\nText.\n\n#### Preview\n\n<Canvas of={Stories.${story}} />\n\n#### Decisions & Information\n\nNone recorded.`;
    const parts: Record<string, string> = {
      Purpose: 'Text.',
      Preview: '<Canvas of={Stories.Default} />\n\n<Controls of={Stories.Default} />',
      Composition: '{/* AUTOGEN:composition START */}\n\n```mermaid\nflowchart LR\n```\n\n{/* AUTOGEN:composition END */}',
      'Decisions & Information': 'None recorded.',
      Variants: block('Outline', 'varOutline'),
      States: block('Empty', 'stateEmpty'),
      Accessibility: 'Text.\n\n<Canvas of={Stories.interactionRemove} />',
      Properties: '<ArgTypes of={Stories.Default} />'
    };
    const page = (change: Record<string, string> = {}, order = PART_SECTIONS) =>
      `import * as Stories from './chip.stories';\n\n<Meta of={Stories} />\n\n${order.map((s) => `## ${s}\n\n${change[s] ?? parts[s]}`).join('\n\n')}\n`;
    const check = (mdx: string, p = part) => mdxProblems('ui/chip.mdx', mdx, p, exportsOf).join('\n');
    expect(check(page())).toBe('');
    expect(check(page({}, [...PART_SECTIONS].reverse()))).toMatch(/H2 sections/);
    expect(check(page({ Preview: '<Canvas of={Stories.Default} />' }))).toMatch(/Preview needs/);
    expect(check(page({ Properties: 'Props: see the code.' }))).toMatch(/Properties needs/);
    expect(check(page({ Composition: 'Button uses Icon.' }))).toMatch(/Composition holds no generated diagram/);
    expect(check(page({ Variants: 'None.' }))).toMatch(/varOutline is not shown under Variants/);
    expect(check(page({ Variants: `${block('Outline', 'varOutline')}\n\n${block('Again', 'varOutline')}` }))).toMatch(/appears 2 times/);
    expect(check(page({ Variants: '### Outline\n\n<Canvas of={Stories.varOutline} />' }))).toMatch(/needs its own `### <Name>` block/);
    expect(check(page({ States: 'Text.' }), { ...part, exports: ['Default', 'varOutline', 'interactionRemove'] })).toMatch(/States has no story; write the line "None."/);
    expect(check(page({ Accessibility: 'Text.', States: `${block('Empty', 'stateEmpty')}\n\n<Canvas of={Stories.interactionRemove} />` }))).toMatch(/interactionRemove is not shown under Accessibility/);
    expect(check(page({ Purpose: '<Canvas of={Stories.Ready} />' }))).toMatch(/names no export/);
    expect(check(page().replace("'./chip.stories'", "'./chip.stories.tsx'"))).toMatch(/without the file extension/);
    const atom = { level: 'Atoms', exports: ['Default', 'Variants', 'States'] };
    const atomPage = page({ Variants: block('Variants', 'Variants'), States: block('States', 'States'), Accessibility: 'Text.' });
    expect(mdxProblems('ui/chip.mdx', atomPage, atom, () => atom.exports)).toEqual([]);
    // A page: no Variants, its var and state stories under States, URL and data for Properties, no Controls.
    const pageOf = { level: 'Pages', exports: ['Default', 'varList', 'stateEmpty', 'interactionOpen'] };
    const pageSections: Record<string, string> = {
      ...parts,
      Preview: '<Canvas of={Stories.Default} />',
      States: `${block('List', 'varList')}\n\n${block('Empty', 'stateEmpty')}`,
      Accessibility: 'Text.\n\n<Canvas of={Stories.interactionOpen} />',
      'URL and data': 'Text.'
    };
    const pageDoc = (order: string[]) =>
      `import { Canvas, Meta } from '@storybook/addon-docs/blocks';\nimport * as Stories from './items.stories';\n\n<Meta of={Stories} />\n\n# Items\n\n${order.map((t) => `## ${t}\n\n${pageSections[t]}`).join('\n\n')}\n`;
    expect(mdxProblems('src/routes/items.mdx', pageDoc(PAGE_SECTIONS), pageOf, () => pageOf.exports)).toEqual([]);
    expect(mdxProblems('src/routes/items.mdx', pageDoc(PART_SECTIONS.map((t) => (t === 'Properties' ? 'URL and data' : t))), pageOf, () => pageOf.exports).join()).toMatch(/H2 sections/);
  });

  it('Overview first', () => {
    const order = storySortOrder("const preview = { parameters: { options: { storySort: { order: ['Register', 'Atoms', ['Overview', '*'], 'Molecules'] } } } };");
    expect(order).toEqual([{ area: 'Register', children: [] }, { area: 'Atoms', children: ['Overview', '*'] }, { area: 'Molecules', children: [] }]);
    expect(overviewFirstProblems(order, ['Atoms'])).toEqual([]);
    expect(overviewFirstProblems(order, ['Molecules']).join()).toMatch(/no \['Overview', '\*'\] right after 'Molecules'/);
  });

  it('JSDoc on every prop', () => {
    expect(propDocProblems('chip.tsx', 'type P = {\n  /** The text. */\n  label: string;\n};\nexport function Chip({ label }: P) {}', 'Chip')).toEqual([]);
    expect(propDocProblems('chip.tsx', 'type P = {\n  /** The text. */\n  label: string;\n  value: string;\n};\nexport function Chip(p: P) {}', 'Chip').join()).toMatch(/chip.tsx:4: the prop value of Chip has no JSDoc/);
    expect(propDocProblems('chip.tsx', "import type { P } from './p';\nexport function Chip(p: P) {}", 'Chip').join()).toMatch(/not visible to the check/);
    expect(propDocProblems('app-settings-menu.tsx', 'export function AppSettingsMenu() {}', 'AppSettingsMenu')).toEqual([]);
  });

  it('R7, R9, R13, R15-R17', () => {
    const form = (body: string, meta?: string) => storyFormProblems(story('Molecules/Chip', body, meta));
    expect(form("export const Default: Story = { args: { onRemove: fn() } };")).toEqual([]);
    expect(storyFormProblems(readStory('f.stories.tsx', "export default { title: 'Molecules/Chip' };")).join()).toMatch(/no `component:`.*satisfies Meta/s);
    expect(form("export const Default: Story = { args: { onRemove: () => {} } };").join()).toMatch(/is no `fn\(\)`/);
    expect(form('export const Default: Story = {};', "component: X, tags: ['autodocs']").join()).toMatch(/drop the `autodocs` tag/);
    expect(form('export const Default: Story = {};', "component: X, argTypes: { onRemove: { action: 'removed' } }").join()).toMatch(/`action` in argTypes/);
    expect(form('export const Default: Story = { render: () => { const [v] = useState(0); return v; } };').join()).toMatch(/calls a hook/);
    expect(form('export const Default: Story = { render: function Stateful() { const [v] = useState(0); return v; } };')).toEqual([]);
    expect(form("export const Default: Story = { parameters: { a11y: { test: 'todo' } } };").join()).toMatch(/sets a11y.test/);
    const off = "parameters: { a11y: { config: { rules: [{ id: 'color-contrast', enabled: false }] } } }";
    expect(form('export const Default: Story = {};', `component: X, ${off}`).join()).toMatch(/the meta turns an axe rule off/);
    expect(form(`export const Default: Story = {\n  ${off}\n};`).join()).toMatch(/without a comment line/);
    expect(form(`export const Default: Story = {\n  // Faded on purpose until beans-30vq.\n  ${off}\n};`)).toEqual([]);
    expect(form("export const Default: Story = { globals: { viewport: { value: 'phone', isRotated: false } } };")).toEqual([]);
    expect(form("export const Default: Story = { globals: { viewport: { value: 'iphone14' } } };").join()).toMatch(/globals.viewport to something else than a preset/);
    expect(form("export const Default: Story = { parameters: { viewport: { defaultViewport: 'mobile1' } } };").join()).toMatch(/sets parameters.viewport/);
  });

  it('R7, R8, R9', () => {
    const preview = (decorators: string, test: string, viewport = 'VIEWPORTS', globalTypes = '') =>
      `const preview = { decorators: [${decorators}], globalTypes: { ${globalTypes} }, parameters: { viewport: { options: ${viewport} }, a11y: { test: '${test}' } } };`;
    expect(previewProblems(preview('withTheme, withApp', 'error'))).toEqual([]);
    expect(previewProblems(preview('withTheme', 'todo')).join()).toMatch(/test: 'error'.*withApp/s);
    expect(previewProblems(preview('withApp', 'error', '{ phone: {} }')).join()).toMatch(/viewport.options: VIEWPORTS/);
    expect(previewProblems(preview('withApp', 'error', 'VIEWPORTS', 'viewport: {}')).join()).toMatch(/no `viewport` global type/);
    const page = (body: string, meta = "parameters: { app: { url: '/items' } }") => pageStoryProblems(story('Pages/Items', body, meta));
    expect(page('export const Default: Story = {};')).toEqual([]);
    expect(page('export const Default: Story = {};', '').join()).toMatch(/no `parameters.app`/);
    expect(page('export const Default: Story = { decorators: [] };').join()).toMatch(/has decorators/);
    expect(page('const r = createRouter({}); export const Default: Story = { render: () => <RouterProvider router={r} /> };').join()).toMatch(/uses RouterProvider.*uses createRouter/s);
  });

  it('R14', () => {
    const part = "const GAP = { 1: 'gap-1', 2: 'gap-2' } as const;\ntype P = { gap?: keyof typeof GAP } & { size: 'a' | 'b' | 'c' | 'd' | 'e' | 'f'; label: string };\nexport function Stack({ gap }: P) {}";
    const types = (argTypes: string) => argTypeProblems(story('Layouts/Stack', '', `component: X, argTypes: { ${argTypes} }`), part, 'Stack');
    expect(types("gap: { control: 'radio', options: [1, 2] }, size: { control: 'select', options: [] }")).toEqual([]);
    expect(types("size: { control: 'select', options: [] }").join()).toMatch(/prop gap of Stack takes 2 values/);
    expect(types("gap: { control: 'radio', options: [1, 2] }, size: { control: 'radio', options: [] }").join()).toMatch(/prop size of Stack takes 6 values.*'select'/);
    const aliased = "export type View = 'list' | 'tree';\nimport type { Mode } from './mode';\ntype P = { view: View; mode: Mode };\nexport function Stack(p: P) {}";
    const unchecked: string[] = [];
    expect(argTypeProblems(story('Layouts/Stack', ''), aliased, 'Stack', unchecked).join()).toMatch(/prop view of Stack takes 2 values/);
    expect(unchecked).toEqual(['Stack.mode (Mode)']);
  });
});

const SECTIONS = ['Purpose', 'Scope', 'Behaviour', 'Exceptions', 'Proof', 'Components'];
const conventions = files(join(src, 'design', 'conventions'), '.mdx');

it('gives every convention its six sections in order, and a proof', () => {
  const problems: string[] = [];
  for (const file of conventions) {
    const text = read(file);
    const name = rel(file);
    // A heading inside a code fence is no section.
    const headings = h2(text);
    if (headings.join('|') !== SECTIONS.join('|')) {
      problems.push(`${name}: the H2 sections are [${headings.join(', ')}]. Use exactly [${SECTIONS.join(', ')}], in this order.`);
      continue;
    }
    const proof = /^## Proof\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)![1];
    if (!proof.includes('<Canvas of=')) problems.push(`${name}: the Proof section has no \`<Canvas of={...} />\`. Embed the story that shows the behaviour.`);
    const specs = [...new Set(proof.match(/e2e\/[\w-]+\.spec\.ts/g) ?? [])];
    if (specs.length === 0) problems.push(`${name}: the Proof section names no spec. Name the e2e spec as \`e2e/<name>.spec.ts\`.`);
    for (const spec of specs) {
      if (!existsSync(join(app, spec))) problems.push(`${name}: the Proof section names ${spec}, which does not exist in frontend-next/. Fix the path or write the spec.`);
    }
  }
  fail(problems);
});

const designPath = join(root, 'DESIGN.md');

it('resolves every relative link of DESIGN.md and links every convention', () => {
  const problems: string[] = [];
  const text = read(designPath);
  const targets = new Set<string>();
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(m[1])) continue;
    const target = resolve(root, m[1].replace(/#.*$/, ''));
    targets.add(target);
    if (!existsSync(target)) problems.push(`DESIGN.md: the link "${m[1]}" does not resolve. Fix the path or remove the link.`);
  }
  for (const file of conventions) {
    if (!targets.has(file)) problems.push(`DESIGN.md: no link to ${rel(file)}. Add a line to the "Conventions" list.`);
  }
  fail(problems);
});

it('keeps only name and description in the DESIGN.md frontmatter', () => {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(read(designPath));
  if (!front) throw new Error('DESIGN.md: no frontmatter. Start the file with a `---` block that holds `name` and `description`.');
  const keys = [...front[1].matchAll(/^([\w-]+):/gm)].map((m) => m[1]).sort();
  expect(
    keys,
    'DESIGN.md: the frontmatter holds only `name` and `description`. Token values live in frontend-next/src/styles/, not in the frontmatter.'
  ).toEqual(['description', 'name']);
});

it('keeps DESIGN.md and PRODUCT.md in the repository root', () => {
  const stray = ['DESIGN.md', 'PRODUCT.md'].filter((name) => existsSync(join(app, name)));
  expect(stray, `frontend-next/${stray.join(', frontend-next/')}: move the file to the repository root; the design tools read it there.`).toEqual([]);
});
