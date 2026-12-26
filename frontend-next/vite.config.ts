import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { forbiddenInFirstLoad, forbiddenWithPart } from './scripts/first-load-guard';
import { shippedNonProduct } from './scripts/shipped-module-guard';
import { licencePlugins } from './scripts/licences';

// `lif-serve` injects <base href> per request; the dev server does not, so on a deep link
// (/items/abc) document.baseURI would be the page URL. The dev server runs at the origin root.
const devBase = (): Plugin => ({
  name: 'lif-dev-base',
  apply: 'serve',
  transformIndexHtml: () => [{ tag: 'base', attrs: { href: '/' }, injectTo: 'head-prepend' }]
});

// The editor and the graph load on demand: a module of theirs in the static closure of the entry fails the build.
const firstLoadGuard = (): Plugin => ({
  name: 'lif-first-load-guard',
  apply: 'build',
  generateBundle(_options, bundle) {
    // `forbiddenWith`: a lazy part by its module, and what must not load with it.
    const { forbiddenModules, forbiddenWith } = JSON.parse(readFileSync(new URL('./size-baseline.json', import.meta.url), 'utf8')) as { forbiddenModules: string[]; forbiddenWith: Record<string, string> };
    const chunks = Object.values(bundle).filter((o) => o.type === 'chunk');
    const found = [
      ...forbiddenInFirstLoad(chunks, forbiddenModules.map((p) => new RegExp(p))),
      ...Object.entries(forbiddenWith).flatMap(([part, module]) => forbiddenWithPart(chunks, new RegExp(part), [new RegExp(module)]))
    ];
    if (found.length) this.error(found.join('\n'));
  }
});

// Documentation and test support never ship: a module of theirs in any chunk fails the build.
const shippedModuleGuard = (): Plugin => ({
  name: 'lif-shipped-module-guard',
  apply: 'build',
  generateBundle(_options, bundle) {
    const found = shippedNonProduct(Object.values(bundle).filter((o) => o.type === 'chunk'));
    if (found.length) this.error(found.join('\n'));
  }
});

// urql keys a request by parsing it only when the document is a string; every operation here is a typed
// DocumentNode (src/graphql/generated.ts), so the GraphQL parser (1.6 KB gzip of the first load) is dead weight.
// A string document fails in the production build with the message below; the dev server and the tests keep the real parser.
// On an urql update, check that `parse` is still used only by `keyDocument` (src/graphql/documents.test.ts forbids string documents).
const GRAPHQL_WEB = '@0no-co/graphql.web';
const noGraphqlParser = (): Plugin => ({
  name: 'lif-no-graphql-parser',
  enforce: 'pre',
  apply: 'build',
  async resolveId(source, importer, options) {
    if (source !== GRAPHQL_WEB) return null;
    const real = await this.resolve(source, importer, { ...options, skipSelf: true });
    return real && `\0no-parser:${real.id}`;
  },
  load(id) {
    if (!id.startsWith('\0no-parser:')) return null;
    const message = 'A GraphQL document must be a typed DocumentNode (src/graphql/generated.ts); the production build has no parser for strings.';
    return `export * from ${JSON.stringify(id.slice('\0no-parser:'.length))};\nexport const parse = () => { throw new Error(${JSON.stringify(message)}); };`;
  }
});

// Vite and Rolldown put a few helpers of their own into the bundle; licences.txt names both.
const viteJson = createRequire(import.meta.url).resolve('vite/package.json');
const licences = licencePlugins(fileURLToPath(new URL('.', import.meta.url)), {
  vite: dirname(viteJson),
  rolldown: dirname(createRequire(viteJson).resolve('rolldown/package.json'))
});

export default defineConfig({
  // Relative asset URLs: lif-serve injects <base href> per request (internal/web/embed.go).
  base: './',
  // The polyfill (0.2 KB of the first load) serves browsers without <link rel=modulepreload>; they only lose a loading hint.
  // The preload lists name every chunk a lazy part imports and sit in the first load (0.55 KB), so only style sheets stay in them: a
  // lazy part fetches its script imports one or two hops later (the Roadmap four), from the same machine.
  build: { modulePreload: { polyfill: false, resolveDependencies: (_file, deps) => deps.filter((dep) => dep.endsWith('.css')) } },
  // A run of the e2e suite gives its dev servers their own optimizer cache (run.mjs), so two runs at once do not share one.
  cacheDir: process.env.LIF_VITE_CACHE || undefined,
  plugins: [devBase(), react(), tailwindcss(), noGraphqlParser(), firstLoadGuard(), shippedModuleGuard(), licences.app],
  worker: { plugins: () => [licences.worker] },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // No `build.manifest`: it would put `.vite/manifest.json` into dist/, the folder lif-serve --ui-dir serves.
  // The API of `mise dev`: lif-serve on LIF_PORT, 22880 by default (mise.toml).
  server: { proxy: { '/api': { target: process.env.LIF_DEV_API ?? `http://127.0.0.1:${process.env.LIF_PORT || '22880'}`, ws: true } } }
});
