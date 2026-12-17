import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs: lif-serve injects <base href> per request (internal/web/embed.go).
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // No `build.manifest`: it would put `.vite/manifest.json` into dist/, the folder lif-serve --ui-dir serves.
  server: { proxy: { '/api': { target: 'http://127.0.0.1:22800', ws: true } } }
});
