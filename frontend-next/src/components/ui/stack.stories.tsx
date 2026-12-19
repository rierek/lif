import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Stack } from './stack';

/** A sample child: a filled box with a label. */
const Box = ({ children }: { children: string }) => <div className="border border-border bg-inset px-3 py-2 text-text">{children}</div>;

const meta = {
  title: 'Layouts/Stack',
  component: Stack,
  parameters: { layout: 'padded' },
  argTypes: {
    gap: { control: 'radio', options: [undefined, 1, 2, 3, 4] },
    direction: { control: 'radio', options: ['column', 'row'] }
  },
  args: {
    gap: 3,
    children: (
      <>
        <Box>Toolbar</Box>
        <Box>Table</Box>
        <Box>Footer</Box>
      </>
    )
  }
} satisfies Meta<typeof Stack>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A column: each child as wide as the stack, 0.75rem apart (the toolbar above the table of the items page). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const [first, second] = canvasElement.querySelectorAll<HTMLElement>(':scope > div > div');
    await expect(second.getBoundingClientRect().top - first.getBoundingClientRect().bottom).toBe(12);
  }
};

/** A row: the children side by side. */
export const varRow: Story = {
  args: { direction: 'row', gap: 2 }
};

/** The content may be out of date (a stale connection): faded. */
export const stateDimmed: Story = {
  args: { dimmed: true },
  // Faded text is below the contrast minimum: the look of the stale items table, kept as it is until beans-30vq ("Stale list recedes by colour and passes AA").
  parameters: { a11y: { config: { rules: [{ id: 'color-contrast', enabled: false }] } } }
};
