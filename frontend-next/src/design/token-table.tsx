import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import fekTheme from '@/styles/fek-theme.css?raw';
import ctpTones from '@/styles/ctp-tones.css?raw';
import lifTheme from '@/styles/lif-theme.css?raw';
import './token-table.css';

// Token names and the formulas of radius and font come from the stylesheets as text (the option blocks of lab.css are not listed).
// Every value shown is read from the browser: the page cannot drift from the tokens.
const sources = import.meta.glob(['/src/**/*.tsx', '!/src/design/**', '!/src/testing/**', '!/src/**/*.stories.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const usedClasses = Object.values(sources).join('\n');

/** The declarations (`--name: value;`) of `css`; the first one of a name wins. */
function declarations(css: string) {
  const found = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)) if (!found.has(name)) found.set(name, value.trim());
  return found;
}

/** The names of the `:root` blocks (selector `:root` or `:root, .dark` on one line), grouped by their one-line comments. */
function groups(css: string, fallback: string) {
  const out = [{ title: fallback, names: [] as string[] }];
  for (const [, block] of css.matchAll(/^:root(?:, \.dark)?\s*\{([^}]*)\}/gm)) {
    for (const line of block.split('\n')) {
      const title = line.match(/^\s*\/\*\s*(.+?)\s*\*\/\s*$/)?.[1];
      if (title) out.push({ title, names: [] });
      const name = line.match(/^\s*(--[\w-]+)\s*:/)?.[1];
      if (name) out.at(-1)!.names.push(name);
    }
  }
  return out.filter((g) => g.names.length);
}

/** The distinct values of the capture group of `pattern` in the app source, in order of use. */
function used(pattern: RegExp) {
  return [...new Set([...usedClasses.matchAll(pattern)].map((m) => m[1]))].sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
}

const root = document.documentElement;
const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribe, () => root.classList.contains('dark'));

/** One table row. `read` runs after every render, on the sample element, so a change of theme shows at once. */
function Row({ label, read, className, style, children }: { label: string; read: (sample: HTMLElement) => string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  useDark();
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

function Section({ title, children }: { title: string; children: ReactNode }) {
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

const computed = (...props: string[]) => (el: HTMLElement) => props.map((p) => getComputedStyle(el).getPropertyValue(p)).join(' / ');
const rootValue = (name: string) => () => getComputedStyle(root).getPropertyValue(name).trim();

export function TokenTable() {
  const lif = declarations(lifTheme);
  const roles = groups(fekTheme, 'colour roles');
  const tones = groups(ctpTones, 'tones');
  const lifGroups = groups(lifTheme, 'lif');
  const lifNames = (title: string) => lifGroups.find((g) => g.title === title)?.names ?? [];
  const radii = [...lif].filter(([name]) => name.startsWith('--radius'));
  const fonts = [...lif].filter(([name]) => name.startsWith('--font'));
  const colours = ['text roles', 'lines and washes'].flatMap((title) => lifGroups.filter((g) => g.title === title));
  return (
    <div className="tokens">
      {[...roles, ...colours, ...tones].map(({ title, names }) => (
        <Section key={title} title={title}>
          {names.map((name) => (
            <Row key={name} label={name} read={rootValue(name)} className="swatch" style={{ background: `var(${name})` }} />
          ))}
        </Section>
      ))}
      <Section title="control and row sizes">
        {lifNames('control and row sizes').map((name) => (
          <Row key={name} label={name} read={computed('height')} className="shape" style={{ height: `var(${name})`, borderRadius: 0 }} />
        ))}
      </Section>
      <Section title="motion">
        {lifNames('motion').map((name) => (
          <Row key={name} label={name} read={rootValue(name)} />
        ))}
      </Section>
      <Section title="radius">
        {radii.map(([name, formula]) => (
          <Row key={name} label={name} read={computed('border-top-left-radius')} className="shape" style={{ borderRadius: formula }} />
        ))}
      </Section>
      <Section title="fonts">
        {fonts.map(([name, stack]) => (
          <Row key={name} label={name} read={computed('font-family')} style={{ fontFamily: stack }}>
            Pack my box with five dozen liquor jugs
          </Row>
        ))}
      </Section>
      <Section title="text scale in use">
        {used(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/g).map((step) => (
          <Row key={step} label={`text-${step}`} read={computed('font-size', 'line-height')} className={`text-${step}`}>
            Pack my box with five dozen liquor jugs
          </Row>
        ))}
      </Section>
      <Section title="spacing scale in use">
        {used(/\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.\d+)?)\b/g).map((step) => (
          <Row key={step} label={`spacing × ${step}`} read={computed('width')} className="bar" style={{ width: `calc(var(--spacing) * ${step})` }} />
        ))}
      </Section>
    </div>
  );
}
