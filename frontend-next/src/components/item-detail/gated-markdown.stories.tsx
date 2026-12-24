import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { items } from '@/testing/items';
import { GatedMarkdown, type ItemLinks } from './gated-markdown';

const source = '## Story-only notes\n\nAn image from another origin:\n\n![A sample chart](https://example.org/chart.png)\n';

/** Holds the loaded embeds, as the item content does. */
function Stateful({ source: text, readingWidth, itemLinks }: { source: string; readingWidth?: boolean; itemLinks?: ItemLinks }) {
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  return <GatedMarkdown source={text} loaded={loaded} onLoad={(key) => setLoaded((prev) => new Set(prev).add(key))} readingWidth={readingWidth} itemLinks={itemLinks} />;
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

/** Markdown whose image from another origin waits behind a button naming its host. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Load image from example.org' })).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeNull();
  }
};

const open = fn();

/** The ID of another item is a link titled with its title; an unknown ID and the open item stay text. */
export const varItemLinks: Story = {
  render: () => (
    <Stateful
      source="Blocked by demo-t007 and `demo-t013`. This is demo-t006; demo-zzzz is no item."
      itemLinks={{ rows: new Map(items.map((row) => [row.id, row])), selfId: 'demo-t006', nav: { href: (id) => `#${id}`, open } }}
    />
  ),
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(['demo-t007', 'demo-t013']);
    await expect(links[0]).toHaveAttribute('title', items.find((row) => row.id === 'demo-t007')!.title);
    await userEvent.click(links[0]!);
    await expect(open).toHaveBeenCalledWith('demo-t007');
  }
};

/** One click loads that one embed. */
export const interactionLoad: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Load image/ }));
    await expect(canvasElement.querySelector('img')).not.toBeNull();
  }
};

/** An image inside a link: the link itself loads it first, and is the link again afterwards. */
export const interactionLoadInLink: Story = {
  render: () => <Stateful source="[![Pump](https://example.org/pump.png)](https://example.org/manual)" />,
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Load image from example.org' });
    await expect(within(link).queryByRole('button')).toBeNull();
    await userEvent.click(link);
    await expect(within(canvasElement).getByRole('link').querySelector('img')).not.toBeNull();
  }
};
