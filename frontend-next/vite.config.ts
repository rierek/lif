import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { forbiddenInFirstLoad } from './scripts/first-load-guard';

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
const notShipped = /\.stories\.|[\\/]src[\\/](?:design|testing)[\\/]|[\\/]@storybook[\\/+]/;
const shippedModuleGuard = (): Plugin => ({
  name: 'lif-shipped-module-guard',
  apply: 'build',
  generateBundle(_options, bundle) {
    const found = Object.values(bundle).flatMap((o) => (o.type === 'chunk' ? Object.keys(o.modules).filter((id) => notShipped.test(id)).map((id) => `${o.fileName} contains ${id}`) : []));
    if (found.length) this.error(found.join('\n'));
  }
});

export default defineConfig({
  // Relative asset URLs: lif-serve injects <base href> per request (internal/web/embed.go).
  base: './',
  // A run of the e2e suite gives its dev servers their own optimizer cache (run.sh), so two runs at once do not share one.
  cacheDir: process.env.LIF_VITE_CACHE || undefined,
  plugins: [devBase(), react(), tailwindcss(), firstLoadGuard(), shippedModuleGuard()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // No `build.manifest`: it would put `.vite/manifest.json` into dist/, the folder lif-serve --ui-dir serves.
  server: { proxy: { '/api': { target: process.env.LIF_DEV_API ?? 'http://127.0.0.1:22800', ws: true } } }
});
