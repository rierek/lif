import type { Meta, StoryObj } from '@storybook/react-vite';
import { Filter, Plus, Settings, Trash2 } from 'lucide-react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from './button';

const meta = {
  title: 'Atoms/Button',
  component: Button,
  parameters: { layout: 'padded' },
  args: { icon: Settings, label: 'Settings', appearance: 'ghost', size: 'default', onClick: fn() },
  argTypes: {
    icon: { control: false },
    appearance: { control: 'select', options: ['ghost', 'outline', 'primary', 'link', 'danger', 'title'] },
    size: { control: 'radio', options: ['default', 'small'] }
  }
} satisfies Meta<typeof Button>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An icon button: the label is the accessible name and the tooltip. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Settings' });
    await expect(button).toHaveAttribute('data-variant', 'icon');
    await expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledOnce();
  }
};

/** The variant follows from the content: text, icon and text, icon alone. */
export const Variants: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Button appearance="outline">Clear search</Button>
      <Button appearance="outline" icon={Plus}>
        New item
      </Button>
      <Button icon={Settings} label="Settings" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const variants = within(canvasElement).getAllByRole('button').map((b) => b.dataset.variant);
    await expect(variants).toEqual(['text', 'icon-text', 'icon']);
  }
};

/** The looks: ghost (quiet, the default), outline (framed), primary (filled in the brand colour), link (text only), danger (destructive). */
export const Appearance: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Button>Ghost</Button>
      <Button appearance="outline">Outline</Button>
      <Button appearance="primary">Primary</Button>
      <Button appearance="link">Show more</Button>
      <h2 className="text-heading text-text">
        <Button appearance="title">A heading that opens a menu</Button>
      </h2>
      <Button appearance="danger" icon={Trash2}>
        Delete
      </Button>
    </div>
  )
};

/** Under a coarse pointer the default size is at least 44 px; the small 24 px box grows its hit area to the row. */
export const Sizes: Story = {
  beforeEach: () => {
    document.documentElement.dataset.pointer = 'coarse';
    return () => delete document.documentElement.dataset.pointer;
  },
  render: () => (
    <div className="flex items-center gap-2">
      <Button icon={Settings} label="Default size" />
      <Button icon={Settings} label="Small size" size="small" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Default size' }).getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getByRole('button', { name: 'Small size' }).getBoundingClientRect().height).toBe(24);
  }
};

/** A disabled button takes no click and recedes. */
export const States: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Settings' });
    await expect(button).toBeDisabled();
    await expect(args.onClick).not.toHaveBeenCalled();
  }
};

/** An icon with a count: the visible text is the count, `label` names the whole button. */
export const Composition: Story = {
  render: () => (
    <Button icon={Filter} label="Filter, 2 set" className="w-auto min-w-(--control-height) gap-1 px-1.5">
      <span aria-hidden className="text-xs font-semibold text-brand">
        2
      </span>
    </Button>
  ),
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Filter, 2 set' });
    await expect(button).toHaveAttribute('data-variant', 'icon-text');
    await expect(button).toHaveTextContent('2');
  }
};
