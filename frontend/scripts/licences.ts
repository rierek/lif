// licences.txt of the production build: name, version and licence text of every package whose code or files ship. vite.config.ts runs
// these plugins; a licence outside ALLOWED, or a package without a licence text, fails the build and is named. Vite's `build.license`
// is not enough: it lists only the modules of chunks, not workers, fonts, other copied files or CSS imports, and it allows anything.
// What no tool can read is stated in reviewed-licences.ts. No check finds a new package or copied code inside a published file that has
// no source map: after adding or updating a dependency, look into what its published files hold.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { REVIEWED, type Reviewed } from './reviewed-licences';

const LICENCE_FILE = 'licences.txt';

// Also the policy for the Go modules: scripts/go-licences.sh reads this line, so keep it one line.
const ALLOWED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1'];

export type Package = { name: string; version: string; licence?: string; text?: string };

/** An SPDX expression of one kind: of "A OR B" one must be allowed, of "A AND B" both. A mix or an exception (WITH) is not. */
export function allowed(expression: string): boolean {
  const inner = expression.replace(/^\((.*)\)$/, '$1');
  return inner.includes(' OR ') ? !inner.includes(' AND ') && inner.split(' OR ').some((id) => ALLOWED.includes(id)) : inner.split(' AND ').every((id) => ALLOWED.includes(id));
}

/** The folder of the installed package a file belongs to; undefined for a file of this app. */
export const packageRoot = (file: string) => /^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+/.exec(file)?.[0];

const licenceName = /^(licen[cs]e|copying|ofl|notice)([-._][\w.-]*)?(?<!\.[cm]?[jt]s)(?<!\.json)$/i;

export function readPackage(root: string): Package {
  const json = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { name: string; version: string; license?: string; licenses?: { type: string }[] };
  const files = readdirSync(root, { withFileTypes: true }).filter((e) => e.isFile() && licenceName.test(e.name)).map((e) => e.name).sort();
  // A NOTICE alone is no licence text.
  const text = files.some((file) => !/^notice/i.test(file)) ? files.map((file) => readFileSync(join(root, file), 'utf8').trim()).join('\n\n') : undefined;
  return { name: json.name, version: json.version, licence: json.license ?? json.licenses?.map((l) => l.type).join(' OR '), text };
}

/** The packages a source map names beside its own: a published file may hold the code of packages it does not install. */
export function vendoredPackages(sources: string[], own: string): Package[] {
  return sources.flatMap((source) => {
    const path = source.split('node_modules/');
    if (path.length < 2) return [];
    const [first, second] = path.at(-1)!.split('/');
    const name = first!.startsWith('@') ? `${first}/${second}` : first!;
    if (name === own || name === '.pnpm') return [];
    // pnpm names the version in the path: `.pnpm/@scope+name@1.2.3_peers/node_modules/…`; another layout does not.
    const version = new RegExp(`\\.pnpm/${name.replace('/', '\\+')}@([^_/(]+)`).exec(source)?.[1];
    return [{ name, version: version ?? 'unknown' }];
  });
}

/** Every file a style sheet reaches through `@import`: the bundler inlines them, so they are in no module list. */
export function cssClosure(file: string, seen = new Set<string>()): Set<string> {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, specifier = ''] of css.matchAll(/@(?:import|plugin)\s+(?:url\(\s*)?["']([^"']+)["']/g)) {
    if (/^(https?:|data:)/.test(specifier)) continue;
    const next = specifier.startsWith('.') ? resolve(dirname(file), specifier) : packageStyle(specifier, dirname(file));
    if (seen.has(next)) continue;
    seen.add(next);
    if (next.endsWith('.css')) cssClosure(next, seen);
  }
  return seen;
}

function packageStyle(specifier: string, from: string): string {
  const parts = specifier.split('/');
  const name = parts.splice(0, specifier.startsWith('@') ? 2 : 1).join('/');
  const sub = parts.join('/');
  for (let dir = from; ; dir = dirname(dir)) {
    const folder = join(dir, 'node_modules', name);
    if (existsSync(join(folder, 'package.json'))) {
      const root = realpathSync(folder);
      const json = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { style?: string; exports?: Record<string, string | { style?: string }> };
      const entry = json.exports?.[sub ? `./${sub}` : '.'];
      const file = resolve(root, (typeof entry === 'string' ? entry : entry?.style) ?? (sub || (json.style ?? 'index.css')));
      if (existsSync(file)) return file;
    }
    if (dir === dirname(dir)) throw new Error(`licences: cannot follow the CSS import "${specifier}" from ${from}`);
  }
}

/** The text of licences.txt for the packages found, and one line per reason to fail the build. */
export function licenceReport(found: Package[], reviewed: Reviewed): { text: string; problems: string[] } {
  const packages = new Map<string, Package & { inside?: string }>();
  for (const p of found) if (!packages.get(`${p.name}@${p.version}`)?.text) packages.set(`${p.name}@${p.version}`, p);
  const problems: string[] = [];
  const shipped = new Set(found.map((p) => `${p.name}@${p.version}`));
  for (const [key, entry] of Object.entries(reviewed)) {
    // What no file or source map shows is listed because the reviewed list says so, for the version that was looked at.
    if (entry.inSources || (entry.bundledIn && shipped.has(entry.bundledIn))) {
      const [, name = key, version = ''] = /^(.+)@([^@]+)$/.exec(key) ?? [];
      packages.set(key, { name, version, ...packages.get(key), inside: entry.bundledIn ? `bundled in ${entry.bundledIn}` : "copied into the app's sources" });
    } else if (entry.bundledIn || !packages.has(key)) {
      problems.push(`the reviewed entry ${key} matches nothing that ships: look again, then change or delete it in scripts/reviewed-licences.ts`);
    }
  }
  const blocks = [...packages.keys()].sort().map((key) => {
    const p = packages.get(key)!;
    const licence = p.licence ?? reviewed[key]?.licence;
    const text = p.text ?? reviewed[key]?.text;
    if (!licence) problems.push(`${key} states no licence`);
    else if (!allowed(licence)) problems.push(`${key} has the licence ${licence}, which is not allowed (scripts/licences.ts: ALLOWED)`);
    if (!text) problems.push(`${key} has no licence text: add a reviewed one to scripts/reviewed-licences.ts`);
    return `${'='.repeat(80)}\n${p.name}${p.version && ` ${p.version}`} (${licence?.replace(/^\((.*)\)$/, '$1')})${p.inside ? `, ${p.inside}` : ''}\n${'='.repeat(80)}\n\n${text}\n`;
  });
  return { text: `Licences of the third-party software in the lif web UI (${blocks.length} entries)\n\n${blocks.join('\n')}`, problems };
}

/** The packages of the shipped files: `files` holds modules and copied assets, `styles` the style sheets of the module graph. */
export function shippedPackages(files: Iterable<string>, styles: Iterable<string>): Package[] {
  const all = new Set(files);
  for (const style of styles) for (const file of cssClosure(style, new Set([style]))) all.add(file);
  const roots = new Set<string>();
  const vendored: Package[] = [];
  for (const file of all) {
    const root = packageRoot(file);
    if (!root) continue;
    roots.add(root);
    if (!existsSync(`${file}.map`)) continue;
    const { sources } = JSON.parse(readFileSync(`${file}.map`, 'utf8')) as { sources?: string[] };
    vendored.push(...vendoredPackages(sources ?? [], readPackage(root).name));
  }
  return [...[...roots].map(readPackage), ...vendored];
}

type Shipped = { files: Set<string>; styles: Set<string> };
const clean = (id: string) => id.replace(/^\0[\w-]+:/, '').replace(/\?.*$/, '');

/**
 * The two plugins: `worker` collects what each worker bundle holds, `app` adds the page's own and writes the file.
 * `helpers` names the package folders of the bundler's own runtime code, which its virtual modules (`\0vite/…`) ship.
 */
export function licencePlugins(appDir: string, helpers: Record<string, string>, reviewed = REVIEWED): { app: Plugin; worker: Plugin } {
  const shipped: Shipped = { files: new Set(), styles: new Set() };
  const collect: NonNullable<Plugin['generateBundle']> = function (_options, bundle) {
    for (const output of Object.values(bundle)) {
      if (output.type === 'asset') {
        for (const file of output.originalFileNames) shipped.files.add(resolve(appDir, file));
        continue;
      }
      for (const id of output.moduleIds) {
        const helper = /^\0?(\w+)[/:]/.exec(id)?.[1];
        shipped.files.add(helper && helpers[helper] ? join(helpers[helper], 'package.json') : clean(id));
      }
    }
    for (const id of this.getModuleIds()) if (/\.css(\?|$)/.test(id) && existsSync(clean(id))) shipped.styles.add(clean(id));
  };
  return {
    worker: { name: 'lif-licences-worker', apply: 'build', generateBundle: collect },
    app: {
      name: 'lif-licences',
      apply: 'build',
      generateBundle(options, bundle, isWrite) {
        collect.call(this, options, bundle, isWrite);
        const { text, problems } = licenceReport(shippedPackages(shipped.files, shipped.styles), reviewed);
        if (problems.length) this.error(problems.join('\n'));
        this.emitFile({ type: 'asset', fileName: LICENCE_FILE, source: text });
      }
    }
  };
}
