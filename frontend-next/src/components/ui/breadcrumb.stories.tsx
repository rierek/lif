import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Breadcrumb } from './breadcrumb';

const select = fn();

const meta = {
  title: 'Molecules/Breadcrumb',
  component: Breadcrumb,
  parameters: { layout: 'padded' },
  args: {
    label: 'Ancestors',
    items: [
      { id: 'story-1', label: 'Story-only milestone', onSelect: () => select('story-1') },
      { id: 'story-2', label: 'story-2' }
    ]
  }
} satisfies Meta<typeof Breadcrumb>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The outermost step first, each followed by a slash; a step without an action is plain text. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Ancestors' });
    await expect(within(nav).getAllByRole('listitem')).toHaveLength(2);
    await expect(within(nav).getAllByRole('button')).toHaveLength(1);
  }
};

/** Choosing a step runs its action. */
export const interactionSelect: Story = {
  play: async ({ canvasElement }) => {
    select.mockClear();
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Story-only milestone' }));
    await expect(select).toHaveBeenCalledWith('story-1');
  }
};
