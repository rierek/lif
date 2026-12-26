import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { expect } from 'storybook/test';
import fekTheme from '@/styles/fek-theme.css?raw';
import ctpTones from '@/styles/ctp-tones.css?raw';
import lifTheme from '@/styles/lif-theme.css?raw';
import './specimen.css';

// The specimens of the Foundations pages. Token names and formulas come from the stylesheets as text; every value
// shown is read from the browser, so a page cannot drift from the tokens.

export const sheets = { fek: fekTheme, tones: ctpTones, lif: lifTheme };

const sources = import.meta.glob(['/src/**/*.tsx', '!/src/design/**', '!/src/testing/**', '!/src/**/*.stories.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;
/** The app source (no stories, docs or sample data), for the scales "in use". */
export const appSource = Object.values(sources).join('\n');

/** The declarations (`--name: value;`) of `css`; the first one of a name wins. */
export function declarations(css: string) {
  const found = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)) if (!found.has(name)) found.set(name, value.trim());
  return found;
}

/** The names of the `:root` blocks (also `:root, .dark`), grouped by their one-line comments; `fallback` names the names before a block's first comment. */
export function groups(css: string, fallback: string) {
  const out: { title: string; names: string[] }[] = [];
  for (const [, block] of css.matchAll(/^:root(?:,\s*\.dark)?\s*\{([^}]*)\}/gm)) {
    out.push({ title: fallback, names: [] });
    for (const line of block.split('\n')) {
      const title = line.match(/^\s*\/\*\s*(.+?)\s*\*\/\s*$/)?.[1];
      if (title) out.push({ title, names: [] });
      const name = line.match(/^\s*(--[\w-]+)\s*:/)?.[1];
      if (name) out.at(-1)!.names.push(name);
    }
  }
  return out.filter((g) => g.names.length);
}

/** The names of one group of `css`, by its comment title. */
export const group = (css: string, title: string) => groups(css, '').find((g) => g.title === title)?.names ?? [];

/** The distinct values of the capture group of `pattern` in the app source, sorted by number, then by name. */
export function used(pattern: RegExp) {
  return [...new Set([...appSource.matchAll(pattern)].map((m) => m[1]))].sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
}

const root = document.documentElement;
const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
};

/** One table row. `read` runs after every render, on the sample element, so a change of theme shows at once. */
export function Row({ label, read, className, style, children }: { label: string; read: (sample: HTMLElement) => string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  useSyncExternalStore(subscribe, () => root.classList.contains('dark'));
  const sample = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  useLayoutEffect(() => setValue(read(sample.current!)));
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>
        <div ref={sample} className={className} style={style}>
          {children}
        </div>
      </td>
      <td>{value}</td>
    </tr>
  );
}

/** A titled table of rows: token, sample, value. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col">Sample</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

/** The frame of a specimen story: the page colours and the table layout. */
export const Specimen = ({ children }: { children: ReactNode }) => <div className="tokens">{children}</div>;

/** Colour swatches of a group of custom properties. */
export function Swatches({ title, names }: { title: string; names: string[] }) {
  return (
    <Section title={title}>
      {names.map((name) => (
        <Row key={name} label={name} read={rootValue(name)} className="swatch" style={{ background: `var(${name})` }} />
      ))}
    </Section>
  );
}

/** Reads computed properties of the sample. */
export const computed =
  (...props: string[]) =>
  (el: HTMLElement) =>
    props.map((p) => getComputedStyle(el).getPropertyValue(p)).join(' / ');
/** Reads a custom property of the root element. */
export const rootValue = (name: string) => () => getComputedStyle(root).getPropertyValue(name).trim();

export const PANGRAM = 'Pack my box with five dozen liquor jugs';

/** Play test of a specimen story: every table has a row, so a renamed group comment cannot leave a section empty. */
export async function everyTableHasRows({ canvasElement }: { canvasElement: HTMLElement }) {
  const tables = [...canvasElement.querySelectorAll('table')];
  await expect(tables.length).toBeGreaterThan(0);
  for (const table of tables) {
    await expect(table.querySelectorAll('tbody tr').length, table.parentElement?.querySelector('h3')?.textContent ?? '').toBeGreaterThan(0);
  }
}
