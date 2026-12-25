import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { describe, type Problem } from '@/lib/problems';
import { REDUNDANT } from '@/testing/problems';
import { FindingGroup } from './finding-group';

const context = { rows: new Map(), takesNoParent: () => false, allowedParents: () => [] };
const links = (n: number): Problem[] => Array.from({ length: n }, (_, i) => describe({ ...REDUNDANT, itemIds: [`demo-b${i}`, `demo-d${i}`] }, context));

const meta = {
  title: 'Molecules/FindingGroup',
  component: FindingGroup,
  parameters: { layout: 'padded' },
  args: {
    group: 'Links that are not needed',
    problems: links(44),
    nav: { href: (id: string) => `#${id}`, open: fn() },
    offOf: () => undefined,
    saving: new Set<string>(),
    onFix: fn(),
    onRemoveAll: fn()
  }
} satisfies Meta<typeof FindingGroup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The first ten rows, the way to the rest and to remove them all. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const group = within(canvasElement);
    await expect(group.getAllByRole('listitem')).toHaveLength(10);
    await userEvent.click(group.getByRole('button', { name: 'Show all 44 in Links that are not needed' }));
    await expect(group.getAllByRole('listitem')).toHaveLength(44);
    await userEvent.click(group.getByRole('button', { name: 'Remove all 44 links' }));
    await expect(args.onRemoveAll).toHaveBeenCalled();
  }
};

/** Writes are off: the rows recede and no button takes a press. */
export const stateWritesOff: Story = {
  args: { writesOff: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Remove all 44 links' })).toBeDisabled();
  }
};
