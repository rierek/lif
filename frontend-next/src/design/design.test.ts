import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { baselineReference } from '../../scripts/lint-tiers.mjs';

// The conformance gate of the design docs: DESIGN.md, the conventions and the Storybook areas stay in the form the docs promise.
// Every rule names the file and the fix.

const app = resolve(__dirname, '..', '..');
const root = resolve(app, '..');
const src = join(app, 'src');
const rel = (path: string) => relative(root, path);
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
const COMPONENT_AREA = /^(Layouts|Atoms|Molecules|Organisms)\//;
const components = stories.filter((s) => s.title && COMPONENT_AREA.test(s.title));

const areas = (() => {
  const list = /storySort:\s*\{\s*order:\s*\[([^\]]*)\]/.exec(read(join(app, '.storybook', 'preview.tsx')));
  return list ? [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
})();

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

it('has a register row for every Layouts, Atoms, Molecules and Organisms story', () => {
  const rows = read(join(src, 'design', 'components.mdx'))
    .split('\n')
    .filter((line) => line.startsWith('|'));
  const problems: string[] = [];
  for (const { file, title } of components) {
    // The File column is relative to src/components/.
    const planned = relative(join(src, 'components'), file).replace('.stories.tsx', '.tsx');
    if (!rows.some((row) => row.includes(`\`${title}\``) && row.includes(`\`${planned}\``))) {
      problems.push(`${rel(file)}: no row in frontend-next/src/design/components.mdx holds both the story title "${title}" and the file \`${planned}\`. Add the row (ID, name, file, story title, status \`draft\`) and commit it before the code.`);
    }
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

const MDX_SECTIONS = ['Purpose', 'When', 'Props', 'States', 'Accessibility', 'Examples'];

it('gives every component an MDX page with six sections, and every component area an Overview', () => {
  const misses = new Map<string, string[]>();
  const miss = (key: string, text: string) => misses.set(key, [...(misses.get(key) ?? []), text]);
  for (const { file, text, title } of components) {
    const key = `mdx:${relative(app, file)}`;
    const mdx = file.replace('.stories.tsx', '.mdx');
    const name = rel(mdx);
    if (/\btags:\s*\[[^\]]*['"]autodocs['"]/.test(text)) miss(key, `${rel(file)}: drop the \`autodocs\` tag; the docs page is ${name}.`);
    if (!existsSync(mdx)) {
      miss(key, `${name}: missing. Add it for "${title}" with \`<Meta of={Stories} />\` and the sections [${MDX_SECTIONS.join(', ')}].`);
      continue;
    }
    const doc = read(mdx);
    if (!/<Meta\s+of=\{/.test(doc)) miss(key, `${name}: no \`<Meta of={...} />\`. Bind the page to its stories.`);
    if (h2(doc).join('|') !== MDX_SECTIONS.join('|')) miss(key, `${name}: the H2 sections are [${h2(doc).join(', ')}]. Use exactly [${MDX_SECTIONS.join(', ')}], in this order.`);
    const examples = /^## Examples\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc)?.[1] ?? '';
    if (!examples.includes('<Canvas of=') || !examples.includes('<Controls of=')) miss(key, `${name}: the Examples section needs \`<Canvas of={...} />\` and \`<Controls of={...} />\`.`);
  }
  const overviews = files(src, '.mdx').flatMap((file) => [...read(file).matchAll(/<Meta\s+title="([^"]+)\/Overview"\s*\/>/g)].map((m) => m[1]));
  for (const area of new Set(components.map((s) => s.title!.split('/')[0]))) {
    if (!overviews.includes(area)) miss(`overview:${area}`, `${area}: no Overview page. Add an MDX with \`<Meta title="${area}/Overview" />\` (no \`of=\`) that introduces the level.`);
  }
  ratchet('mdx', new Map([...misses].filter(([k]) => k.startsWith('mdx:'))));
  ratchet('overview', new Map([...misses].filter(([k]) => k.startsWith('overview:'))));
});

// Story exports by axis: an Atom shows Default, Variants, Appearance, Sizes, States, Composition; a Layout, Molecule,
// Organism or Page shows Default (what its parent composes; for a Page the normal view), then var<Name>, state<Name>,
// interaction<Name>. The name after the prefix says its subject (stateItemExpanded, not stateExpanded).
const ATOM_EXPORTS = ['Default', 'Variants', 'Appearance', 'Sizes', 'States', 'Composition'];
const PART_EXPORTS = [/^Default$/, /^var[A-Z]\w*$/, /^state[A-Z]\w*$/, /^interaction[A-Z]\w*$/];
const EXPORTS_AREA = /^(Layouts|Atoms|Molecules|Organisms|Pages)\//;

it('names the story exports of every component and page after the axes of its level, Default first', () => {
  const misses = new Map<string, string[]>();
  for (const { file, text, title } of stories.filter((s) => s.title && EXPORTS_AREA.test(s.title))) {
    const names = [...text.matchAll(/^export const (\w+)/gm)].map((m) => m[1]);
    const atom = title!.startsWith('Atoms/');
    const order = names.map((n) => (atom ? ATOM_EXPORTS.indexOf(n) : PART_EXPORTS.findIndex((p) => p.test(n))));
    const allowed = atom ? ATOM_EXPORTS.join(', ') : 'Default, var<Name>, state<Name>, interaction<Name>';
    if (names[0] !== 'Default' || order.includes(-1) || order.some((o, i) => i > 0 && o < order[i - 1])) {
      misses.set(`exports:${relative(app, file)}`, [`${rel(file)}: the exports are [${names.join(', ')}]. Use ${allowed}, in this order, Default first.`]);
    }
  }
  ratchet('exports', misses);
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
