import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { forbiddenInFirstLoad } from './scripts/first-load-guard';
import { shippedNonProduct } from './scripts/shipped-module-guard';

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
    const { forbiddenModules } = JSON.parse(readFileSync(new URL('./size-baseline.json', import.meta.url), 'utf8')) as { forbiddenModules: string[] };
    const chunks = Object.values(bundle).filter((o) => o.type === 'chunk');
    const found = forbiddenInFirstLoad(chunks, forbiddenModules.map((p) => new RegExp(p)));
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

export default defineConfig({
  // Relative asset URLs: lif-serve injects <base href> per request (internal/web/embed.go).
  base: './',
  // The polyfill (0.2 KB of the first load) serves browsers without <link rel=modulepreload>; they only lose a loading hint.
  // The preload lists name every chunk a lazy part imports and sit in the first load (0.3 KB): only the drawer and the Roadmap,
  // which a person waits for, keep theirs; the other parts fetch their imports one hop later.
  build: {
    modulePreload: {
      polyfill: false,
      resolveDependencies: (file, deps) => (/item-details|roadmap-view/.test(file) ? deps : deps.filter((dep) => dep.endsWith('.css')))
    }
  },
  // A run of the e2e suite gives its dev servers their own optimizer cache (run.sh), so two runs at once do not share one.
  cacheDir: process.env.LIF_VITE_CACHE || undefined,
  plugins: [devBase(), react(), tailwindcss(), noGraphqlParser(), firstLoadGuard(), shippedModuleGuard()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // No `build.manifest`: it would put `.vite/manifest.json` into dist/, the folder lif-serve --ui-dir serves.
  server: { proxy: { '/api': { target: process.env.LIF_DEV_API ?? 'http://127.0.0.1:22800', ws: true } } }
});
