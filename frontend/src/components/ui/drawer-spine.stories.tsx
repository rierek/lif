import type { Meta, StoryObj } from '@storybook/react-vite';
import { Layers } from 'lucide-react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DrawerSpine } from './drawer-spine';

const glyph = <Layers aria-hidden className="size-4 shrink-0" />;

const meta = {
  title: 'Atoms/DrawerSpine',
  component: DrawerSpine,
  parameters: { layout: 'padded' },
  args: { orientation: 'vertical', label: 'Back to Items page', glyph, children: 'Items page', onClick: fn() },
  argTypes: { orientation: { options: ['vertical', 'horizontal'], control: 'radio' } },
  decorators: [(Story) => <div className="h-64 w-48 border border-border">{Story()}</div>]
} satisfies Meta<typeof DrawerSpine>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A folded step beside the sheets: the glyph, then the title written downward; choosing it goes back to that step. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Back to Items page' }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  }
};

/** Vertical beside the sheets on a desk; horizontal above the sheet on a phone: the glyph and the title on one line. */
export const Variants: Story = {
  render: (args) => (
    <div className="flex items-start gap-4">
      <div className="h-64 w-12 border border-border">
        <DrawerSpine {...args} orientation="vertical" />
      </div>
      <div className="w-64 border border-border">
        <DrawerSpine {...args} orientation="horizontal" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [vertical, horizontal] = within(canvasElement).getAllByRole('button').map((b) => b.getBoundingClientRect());
    await expect(vertical.height).toBeGreaterThan(vertical.width);
    await expect(horizontal.width).toBeGreaterThan(horizontal.height);
  }
};

/** A long title is cut with an ellipsis on one line; the name and the tooltip hold it whole. */
export const States: Story = {
  args: { label: 'Back to Design foundations: tokens, a component catalogue and page stories', children: 'Design foundations: tokens, a component catalogue and page stories' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /^Back to Design foundations/ })).toHaveAttribute('title', expect.stringContaining('page stories'));
  }
};
