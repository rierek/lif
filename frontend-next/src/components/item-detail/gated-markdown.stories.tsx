import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { GatedMarkdown } from './gated-markdown';

const source = '## Story-only notes\n\nAn image from another origin:\n\n![A sample chart](https://example.org/chart.png)\n';

/** Holds the loaded embeds, as the item content does. */
function Stateful({ source: text, readingWidth }: { source: string; readingWidth?: boolean }) {
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  return <GatedMarkdown source={text} loaded={loaded} onLoad={(key) => setLoaded((prev) => new Set(prev).add(key))} readingWidth={readingWidth} />;
}

const meta = {
  title: 'Molecules/GatedMarkdown',
  component: GatedMarkdown,
  parameters: { layout: 'padded' },
  args: { source, loaded: new Set<string>(), onLoad: fn() },
  render: function Render(args) {
    return <Stateful source={args.source} readingWidth={args.readingWidth} />;
  }
} satisfies Meta<typeof GatedMarkdown>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Markdown whose image from another origin waits behind a placeholder naming its host. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: /Load image from example\.org/ })).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeNull();
  }
};

/** One click loads that one embed. */
export const interactionLoad: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('link', { name: /Load image/ }));
    await expect(canvasElement.querySelector('img')).not.toBeNull();
  }
};
