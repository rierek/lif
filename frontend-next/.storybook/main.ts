import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest'],
  framework: '@storybook/react-vite',
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // Storybook loads vite.config.ts. Drop the app's own `lif-*` plugins: they guard the first load of the app
  // and set the dev <base>, and Storybook is neither.
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: viteConfig.plugins?.filter((p) => !(p && 'name' in p && p.name.startsWith('lif-')))
  })
};

export default config;
