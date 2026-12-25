import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { items } from '@/testing/items';
import { GatedMarkdown, type ItemLinks } from './gated-markdown';

const source = '## Story-only notes\n\nAn image from another origin:\n\n![A sample chart](https://example.org/chart.png)\n';

type StatefulProps = { source: string; headingsUnder?: 2 | 3; readingWidth?: boolean; itemLinks?: ItemLinks; onTaskToggle?: (from: number) => void };

/** Holds the loaded embeds, as the item content does. */
function Stateful({ source: text, ...props }: StatefulProps) {
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  return <GatedMarkdown source={text} loaded={loaded} onLoad={(key) => setLoaded((prev) => new Set(prev).add(key))} {...props} />;
}

const meta = {
  title: 'Molecules/GatedMarkdown',
  component: GatedMarkdown,
  parameters: { layout: 'padded' },
  argTypes: { headingsUnder: { control: 'radio', options: [2, 3] } },
  args: { source, loaded: new Set<string>(), onLoad: fn() },
  render: function Render(args) {
    return <Stateful source={args.source} headingsUnder={args.headingsUnder} readingWidth={args.readingWidth} />;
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
      source="Blocked by demo-t007 and `demo-t013`, part of __demo-f004__ and _demo-e002_. This is demo-t006; demo-zzzz is no item."
      itemLinks={{ rows: new Map(items.map((row) => [row.id, row])), selfId: 'demo-t006', nav: { href: (id) => `#${id}`, open } }}
    />
  ),
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(['demo-t007', 'demo-t013', 'demo-f004', 'demo-e002']);
    await expect(links[0]).toHaveAttribute('title', items.find((row) => row.id === 'demo-t007')!.title);
    await userEvent.click(links[0]!);
    await expect(open).toHaveBeenCalledWith('demo-t007');
  }
};

const tasks = '- [ ] Order the pump\r\n- [ ] Order the pump\r\n\r\n```\r\n- [ ] code, no box\r\n```\r\n\r\n1. [x] Send the drawing\r\n';
const toggle = fn();

/** With a handler the task boxes take a click on their line; each is named by its task and reports where its marker stands. */
export const varTaskBoxes: Story = {
  render: () => <Stateful source={tasks} onTaskToggle={toggle} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('checkbox')).toHaveLength(3);
    await expect(canvas.getByRole('checkbox', { name: 'Send the drawing' })).toBeChecked();
    await userEvent.click(canvas.getAllByRole('checkbox', { name: 'Order the pump' })[1]!);
    await expect(toggle).toHaveBeenCalledWith(tasks.indexOf('[', tasks.indexOf('[') + 1));
  }
};

/** Without a handler the boxes are off. */
export const stateTaskBoxesOff: Story = {
  render: () => <Stateful source={tasks} />,
  play: async ({ canvasElement }) => {
    for (const box of within(canvasElement).getAllByRole('checkbox')) await expect(box).toBeDisabled();
  }
};

/** One click loads that one embed. */
export const interactionLoad: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Load image/ }));
    await expect(canvasElement.querySelector('img')).not.toBeNull();
  }
};

/** A link to a remote medium around a remote image: the first click loads the image alone, not the preview of the link's target. */
export const interactionLoadInMediaLink: Story = {
  render: () => <Stateful source="[![Pump](https://example.org/thumb.png)](https://example.org/big.png)" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('link', { name: 'Load image from example.org' }));
    await waitFor(() => expect(canvasElement.querySelector('img[src$="thumb.png"]')).not.toBeNull());
    await expect(within(document.body).queryByRole('dialog')).toBeNull();
    await expect(document.body.querySelector('img[src$="big.png"]')).toBeNull();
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
