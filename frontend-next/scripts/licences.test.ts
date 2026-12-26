import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { allowed, cssClosure, licencePlugins, licenceReport, shippedPackages, vendoredPackages } from './licences';

let app: string;
beforeEach(() => (app = mkdtempSync(join(tmpdir(), 'lif-licences-'))));
afterEach(() => rmSync(app, { recursive: true, force: true }));

function write(path: string, content: string): string {
  mkdirSync(dirname(join(app, path)), { recursive: true });
  writeFileSync(join(app, path), content);
  return join(app, path);
}

/** An installed package; returns the path of its script. */
function install(name: string, json: object, files: Record<string, string> = {}): string {
  write(`node_modules/${name}/package.json`, JSON.stringify({ name, version: '1.0.0', ...json }));
  for (const [file, content] of Object.entries(files)) write(`node_modules/${name}/${file}`, content);
  return write(`node_modules/${name}/index.js`, '');
}

/** What the two hooks do with a bundle of these modules: the text of licences.txt, or the error of the build. */
function build(modules: string[], worker: string[] = []): string {
  const plugins = licencePlugins(app, {}, {});
  let written = '';
  const context = {
    getModuleIds: () => [],
    error: (message: string) => {
      throw new Error(message);
    },
    emitFile: (file: { source: string }) => (written = file.source)
  };
  const run = (plugin: typeof plugins.app, ids: string[]) => (plugin.generateBundle as (...a: unknown[]) => void).call(context, {}, { 'a.js': { type: 'chunk', moduleIds: ids } }, true);
  if (worker.length) run(plugins.worker, worker);
  run(plugins.app, modules);
  return written;
}

describe('the licence file of the build', () => {
  it('names each shipped package with version and licence text', () => {
    const text = build([install('good', { license: 'MIT' }, { LICENSE: 'Copyright Good' }), '/app/src/main.tsx']);
    expect(text).toContain('(1 entries)');
    expect(text).toContain('good 1.0.0 (MIT)');
    expect(text).toContain('Copyright Good');
  });

  it('fails on a licence outside the list and names the package', () => {
    const bad = install('evil', { license: 'GPL-3.0-only' }, { LICENSE: 'GPL' });
    expect(() => build([bad])).toThrow('evil@1.0.0 has the licence GPL-3.0-only, which is not allowed');
  });

  it('checks what only a worker holds', () => {
    const bad = install('evil', { license: 'GPL-3.0-only' }, { LICENSE: 'GPL' });
    expect(() => build([], [bad])).toThrow('evil@1.0.0');
  });

  it('fails on a package without a licence text, a NOTICE alone or a script named like one included', () => {
    const bare = install('bare', { license: 'MIT' }, { NOTICE: 'a notice', 'license.js': '' });
    expect(() => build([bare])).toThrow('bare@1.0.0 has no licence text');
  });

  it('takes a reviewed text for a package that brings none', () => {
    const found = [{ name: 'bare', version: '1.0.0' }];
    const reviewed = { 'bare@1.0.0': { licence: 'MIT', from: 'upstream', text: 'Copyright Bare' } };
    const report = licenceReport(found, reviewed);
    expect(report.problems).toEqual([]);
    expect(report.text).toContain('Copyright Bare');
    expect(licenceReport([{ name: 'bare', version: '2.0.0' }], reviewed).problems).toContain('bare@2.0.0 states no licence');
  });

  it('lists what the reviewed list says is inside a package, for the version looked at', () => {
    const reviewed = { 'hidden@1.0.0': { licence: 'MIT', from: 'upstream', text: 'Copyright Hidden', bundledIn: 'carrier@1.0.0' } };
    const carrier = { name: 'carrier', version: '1.0.0', licence: 'MIT', text: 'c' };
    const report = licenceReport([{ ...carrier, version: '2.0.0' }, carrier], reviewed);
    expect(report.problems).toEqual([]);
    expect(report.text).toContain('hidden 1.0.0 (MIT), bundled in carrier@1.0.0');
  });

  it('lists copied code of the sources without a package, with plain brackets', () => {
    const report = licenceReport([], { 'Some colours': { licence: '(MIT OR ISC)', from: 'upstream', text: 'Copyright Colours', inSources: true } });
    expect(report.problems).toEqual([]);
    expect(report.text).toContain("\nSome colours (MIT OR ISC), copied into the app's sources\n");
  });

  it('fails on a reviewed entry that matches nothing', () => {
    const carrier = { name: 'carrier', version: '1.1.0', licence: 'MIT', text: 'c' };
    const entry = { licence: 'MIT', from: 'upstream', text: 't' };
    const report = licenceReport([carrier], { 'hidden@1.0.0': { ...entry, bundledIn: 'carrier@1.0.0' }, 'gone@1.0.0': entry });
    expect(report.problems.map((p) => p.split(' matches nothing')[0])).toEqual(['the reviewed entry hidden@1.0.0', 'the reviewed entry gone@1.0.0']);
    expect(report.text).not.toContain('hidden');
  });

  it('finds the packages a source map names, installed or not', () => {
    const script = install('carrier', { license: 'MIT' }, { LICENSE: 'c', 'index.js.map': JSON.stringify({ sources: ['../../node_modules/.pnpm/@scope+held@2.0.0_x@1/node_modules/@scope/held/a.js', './src/own.ts'] }) });
    expect(shippedPackages([script], []).map((p) => `${p.name}@${p.version}`)).toEqual(['carrier@1.0.0', '@scope/held@2.0.0']);
    expect(vendoredPackages(['webpack://LIB/node_modules/lost/index.js', '../node_modules/carrier/x.js'], 'carrier')).toEqual([{ name: 'lost', version: 'unknown' }]);
  });

  it('follows the style imports that no module list holds', () => {
    install('@fonts/sans', { license: 'OFL-1.1', exports: { '.': { style: './index.css' } } }, { 'index.css': '', OFL: 'font' });
    install('kit', { license: 'MIT', exports: { './kit.css': './dist/kit.css' } }, { 'dist/kit.css': '@import "@fonts/sans";', LICENSE: 'kit' });
    const style = write('src/app.css', '/* @import "gone"; */\n@import "kit/kit.css";\n@import url("./other.css");');
    write('src/other.css', '');
    expect(shippedPackages([], cssClosure(style)).map((p) => p.name).sort()).toEqual(['@fonts/sans', 'kit']);
    expect(() => cssClosure(write('src/broken.css', '@import "absent";'))).toThrow('cannot follow the CSS import "absent"');
  });

  it.each([
    ['MIT', true],
    ['(MPL-2.0 OR Apache-2.0)', true],
    ['MIT AND ISC', true],
    ['MIT AND GPL-2.0', false],
    ['(MIT OR ISC) AND GPL-2.0', false],
    ['Apache-2.0 WITH LLVM-exception', false],
    ['SEE LICENSE IN LICENSE.md', false]
  ])('allows %s: %s', (expression, expected) => expect(allowed(expression)).toBe(expected));
});
