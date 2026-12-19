import { DocsContainer } from '@storybook/addon-docs/blocks';
import type { Decorator, Preview } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import { themes } from 'storybook/theming';
import { client } from '@/lib/client';
import { startWorkflowStore } from '@/lib/workflow';
import './storybook.css';

const root = document.documentElement;
// First paint: the URL carries the theme global (`globals=theme:dark`). After that the `.dark` class on <html> holds the theme; it survives the remount of a docs page.
root.classList.toggle('dark', new URLSearchParams(location.search).get('globals')?.split(';').includes('theme:dark') ?? false);

// Decorators do not run for MDX-only pages, so this container follows the theme global there.
const ThemedDocsContainer: typeof DocsContainer = ({ children, context }) => {
  const [dark, setDark] = useState(() => root.classList.contains('dark'));
  useEffect(() => {
    const channel = addons.getChannel();
    const onGlobals = ({ globals }: { globals: { theme?: string } }) => setDark(globals.theme === 'dark');
    channel.on(GLOBALS_UPDATED, onGlobals);
    return () => channel.off(GLOBALS_UPDATED, onGlobals);
  }, []);
  root.classList.toggle('dark', dark);
  return (
    <DocsContainer context={context} theme={dark ? themes.dark : themes.light}>
      {children}
    </DocsContainer>
  );
};

const withTheme: Decorator = (Story, context) => {
  root.classList.toggle('dark', context.globals.theme === 'dark');
  return <Story />;
};

const preview: Preview = {
  decorators: [withTheme],
  // The atoms read status and type colours from the workflow store; `client` is the fake (main.ts).
  loaders: [() => startWorkflowStore(client)],
  // The story tests run once per theme: vitest.config.ts sets STORYBOOK_THEME for each project.
  initialGlobals: { theme: import.meta.env.STORYBOOK_THEME === 'dark' ? 'dark' : 'light' },
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' }
        ],
        dynamicTitle: true
      }
    }
  },
  parameters: {
    layout: 'fullscreen',
    docs: { container: ThemedDocsContainer },
    // Storybook reads storySort statically, so the order is a literal. The conformance gate reads this list.
    options: { storySort: { order: ['Foundations', 'Layouts', 'Atoms', 'Molecules', 'Organisms', 'Pages', 'Conventions', 'Lab'] } },
    // An axe violation fails the story in the test run.
    a11y: { test: 'error' }
  }
};

export default preview;
