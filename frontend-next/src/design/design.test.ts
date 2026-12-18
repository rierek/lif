import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, it } from 'vitest';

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
  for (const file of files(src, '.stories.tsx')) {
    const meta = /(?:\bmeta\b[^=\n]*=|export default)\s*\{\s*title:\s*(['"`])([^'"`]+)\1/.exec(read(file));
    if (meta) check(file, meta[2]);
    else problems.push(`${rel(file)}: no literal \`title\` found in the story meta. Write \`const meta = { title: '<area>/<name>', ... }\`.`);
  }
  for (const file of files(src, '.mdx')) {
    for (const m of read(file).matchAll(/<Meta\b[^>]*\btitle="([^"]+)"/g)) check(file, m[1]);
  }
  fail(problems);
});

it('has a register row for every Atoms, Molecules and Organisms story', () => {
  const rows = read(join(src, 'design', 'components.mdx'))
    .split('\n')
    .filter((line) => line.startsWith('|'));
  const problems: string[] = [];
  for (const file of files(src, '.stories.tsx')) {
    const title = /(?:\bmeta\b[^=\n]*=|export default)\s*\{\s*title:\s*(['"`])([^'"`]+)\1/.exec(read(file))?.[2];
    if (!title || !/^(Atoms|Molecules|Organisms)\//.test(title)) continue;
    const planned = relative(app, file).replace('.stories.tsx', '.tsx');
    if (!rows.some((row) => row.includes(`\`${title}\``) && row.includes(`\`${planned}\``))) {
      problems.push(`${rel(file)}: no row in frontend-next/src/design/components.mdx holds both the story title "${title}" and the file \`${planned}\`. Add the row (ID, name, level, file, story title, story exports, status \`draft\`) and commit it before the code.`);
    }
  }
  fail(problems);
});

const SECTIONS = ['Purpose', 'Scope', 'Behaviour', 'Exceptions', 'Proof', 'Components'];
const conventions = files(join(src, 'design', 'conventions'), '.mdx');

it('gives every convention its six sections in order, and a proof', () => {
  const problems: string[] = [];
  for (const file of conventions) {
    const text = read(file);
    const name = rel(file);
    // A heading inside a code fence is no section.
    const headings = [...text.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);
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
