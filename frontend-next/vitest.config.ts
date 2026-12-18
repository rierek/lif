import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

// Every story runs once per theme (see `initialGlobals` in .storybook/preview.tsx).
const storyProject = (theme: 'light' | 'dark') => ({
  resolve: { alias },
  // The story project does not read vite.config.ts, so it brings the Tailwind plugin that src/index.css needs.
  plugins: [tailwindcss(), storybookTest({ configDir: '.storybook' })],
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
