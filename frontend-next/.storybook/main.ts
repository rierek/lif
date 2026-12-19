import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';
import remarkGfm from 'remark-gfm';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.tsx'],
  addons: [
    // MDX 3 knows no GitHub tables: without remark-gfm a table in an MDX page renders as raw text.
    { name: '@storybook/addon-docs', options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } } },
    '@storybook/addon-a11y',
    '@storybook/addon-vitest'
  ],
  framework: '@storybook/react-vite',
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // Storybook loads vite.config.ts. Drop the app's own `lif-*` plugins: they guard the first load of the app
  // and set the dev <base>, and Storybook is neither.
  // The page stories run on sample data: the transport module `@/lib/client` is replaced by the fake. Vite matches
  // an alias list in order, so the specific entry must come before `@`.
  viteFinal: (viteConfig) => {
    const alias = viteConfig.resolve?.alias;
    return {
      ...viteConfig,
      plugins: viteConfig.plugins?.filter((p) => !(p && 'name' in p && p.name.startsWith('lif-'))),
      resolve: {
        ...viteConfig.resolve,
        alias: [
          { find: '@/lib/client', replacement: fileURLToPath(new URL('../src/testing/fake-client.ts', import.meta.url)) },
          ...(Array.isArray(alias) ? alias : Object.entries(alias ?? {}).map(([find, replacement]) => ({ find, replacement })))
        ]
      }
    };
  }
};

export default config;
