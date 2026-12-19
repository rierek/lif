import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { items } from '@/testing/items';
import { RelationList } from './relation-list';

const sample = (id: string) => items.find((row) => row.id === id)!;
const entry = (id: string) => ({ id, title: sample(id).title, status: sample(id).status });

const meta = {
  title: 'Molecules/RelationList',
  component: RelationList,
  parameters: { layout: 'padded' },
  args: {
    nav: { href: (id: string) => `#${id}`, open: fn(), scope: fn() },
    rowTestId: 'child',
    entries: ['demo-t006', 'demo-t007', 'demo-b008'].map(entry)
  },
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof RelationList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Children of an item: the status glyph, then the title as a link of two lines at most. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByTestId('child');
    await expect(rows).toHaveLength(3);
    await expect(within(rows[0]).getByTestId('status')).toHaveAccessibleName(sample('demo-t006').status);
  }
};

/** Links: a finished item is struck through, a link only the other item lists is marked. */
export const varLinks: Story = {
  args: { rowTestId: 'relation', entries: [{ ...entry('demo-t006'), done: true, otherSide: true }, { ...entry('demo-t013'), done: false }] },
  play: async ({ canvasElement }) => {
    const [done, open] = within(canvasElement).getAllByTestId('relation');
    await expect(done).toHaveAttribute('data-done', 'true');
    await expect(within(done).getByTestId('listed-other')).toHaveAccessibleName('Listed on the other item');
    await expect(within(open).queryByTestId('listed-other')).toBeNull();
  }
};

/** Active blockers: a note follows a blocker that comes from a parent. */
export const varNote: Story = {
  args: { rowTestId: 'blocker', label: 'Active blockers', entries: [{ ...entry('demo-t007'), note: 'from a parent' }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('list', { name: 'Active blockers' })).toHaveTextContent('from a parent');
  }
};
