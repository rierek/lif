import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));
const alias = { '@': src };

// Every Base UI subpath the source imports. The story run finds them only as the stories load; on a cold cache the
// optimizer then bundles them mid-run, reloads the page, and the run hangs. Listed here, they are bundled up front.
const baseUi = [
  ...new Set(
    readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
      .flatMap((e) => readFileSync(join(e.parentPath, e.name), 'utf8').match(/@base-ui\/react\/[\w-]+/g) ?? [])
  )
].sort();

// Every story runs once per theme (see `initialGlobals` in .storybook/preview.tsx).
const storyProject = (theme: 'light' | 'dark') => ({
  resolve: { alias },
  // The story project does not read vite.config.ts, so it brings the Tailwind plugin that src/index.css needs.
  plugins: [tailwindcss(), storybookTest({ configDir: '.storybook' })],
  // React Flow loads with the first canvas story: found then, the optimizer would reload the page mid-run.
  optimizeDeps: { include: [...baseUi, '@xyflow/react'] },
  test: {
    name: `stories-${theme}`,
    env: { STORYBOOK_THEME: theme },
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' as const }] }
  }
});

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'unit', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] } },
      storyProject('light'),
      storyProject('dark')
    ]
  }
});
