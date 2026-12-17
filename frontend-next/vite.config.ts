import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

// `lif-serve` injects <base href> per request; the dev server does not, so on a deep link
// (/items/abc) document.baseURI would be the page URL. The dev server runs at the origin root.
const devBase = (): Plugin => ({
  name: 'lif-dev-base',
  apply: 'serve',
  transformIndexHtml: () => [{ tag: 'base', attrs: { href: '/' }, injectTo: 'head-prepend' }]
});

export default defineConfig({
  // Relative asset URLs: lif-serve injects <base href> per request (internal/web/embed.go).
  base: './',
  plugins: [devBase(), react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // No `build.manifest`: it would put `.vite/manifest.json` into dist/, the folder lif-serve --ui-dir serves.
  server: { proxy: { '/api': { target: process.env.LIF_DEV_API ?? 'http://127.0.0.1:22800', ws: true } } }
});
