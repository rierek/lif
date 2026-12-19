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
    direction: { control: 'radio', options: ['column', 'row'] },
    justify: { control: 'radio', options: ['start', 'between'] },
    align: { control: 'radio', options: ['stretch', 'start', 'center'] },
    tone: { control: 'radio', options: ['default', 'dim'] }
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

/** A row spread to both ends, the children centred across it. The sidebar spreads its column the same way: navigation at the top, theme choice at the foot. */
export const varSpread: Story = {
  args: { direction: 'row', justify: 'between', align: 'center' },
  play: async ({ canvasElement }) => {
    const stack = canvasElement.querySelector<HTMLElement>(':scope > div')!;
    const last = stack.lastElementChild!.getBoundingClientRect();
    await expect(Math.round(stack.getBoundingClientRect().right - last.right)).toBe(0);
  }
};

/** A column whose children keep their own width (a control at the foot of the sidebar). */
export const varStart: Story = {
  args: { align: 'start' },
  play: async ({ canvasElement }) => {
    const stack = canvasElement.querySelector<HTMLElement>(':scope > div')!;
    await expect(stack.firstElementChild!.getBoundingClientRect().width).toBeLessThan(stack.getBoundingClientRect().width);
  }
};

/** The content may be out of date (a stale connection): it recedes by colour, over the text colour its parts set, and keeps AA. */
export const stateDim: Story = {
  args: {
    tone: 'dim',
    children: (
      <>
        <p className="text-text">Toolbar</p>
        <p className="text-text">Table</p>
        <p className="text-text">Footer</p>
      </>
    )
  },
  play: async ({ canvasElement }) => {
    const stack = canvasElement.querySelector<HTMLElement>(':scope > div')!;
    await expect(getComputedStyle(stack).opacity).toBe('1');
    for (const part of stack.querySelectorAll('p')) await expect(getComputedStyle(part).color).toBe(getComputedStyle(stack).color);
    await expect(getComputedStyle(stack).color).not.toBe(getComputedStyle(canvasElement).color);
  }
};
