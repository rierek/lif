import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { copyFormats, formatName } from '@/lib/interaction-core';
import { CopyHint } from './copy-hint';

const formats = (count: number, childless = false) => copyFormats(count, childless).map((format) => ({ second: format.keys[0].slice(2), label: formatName(format.label), off: format.off }));

const meta = {
  title: 'Molecules/CopyHint',
  component: CopyHint,
  parameters: { layout: 'padded' },
  args: { of: '“Rate limit per token”', formats: formats(1) }
} satisfies Meta<typeof CopyHint>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One item: every format and its second key. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('listitem')).toHaveLength(7);
    await expect(within(canvasElement).getByText('Front matter').closest('li')).toHaveTextContent(/^m/);
  }
};

/** An item without an open child: the two formats that name children are off and say why. */
export const stateNoOpenChildren: Story = {
  args: { formats: formats(1, true) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText('No open children')).toHaveLength(2);
  }
};

/** Several checked items: only the formats that give one line each. */
export const stateSeveral: Story = {
  args: { of: '3 items', formats: formats(3) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('listitem')).toHaveLength(2);
  }
};
