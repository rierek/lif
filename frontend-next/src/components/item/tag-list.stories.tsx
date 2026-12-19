import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { TagList } from './tag-list';

const tagged = items.find((row) => row.tags.length > 1)!;

const meta = {
  title: 'Molecules/TagList',
  component: TagList,
  parameters: { layout: 'padded' },
  args: { tags: tagged.tags }
} satisfies Meta<typeof TagList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The tags of a sample item as round pills. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole('list', { name: 'Tags' });
    await expect(within(list).getAllByRole('listitem')).toHaveLength(tagged.tags.length);
  }
};

/** Many tags in a narrow column: the row wraps, no pill is cut. */
export const varManyTags: Story = {
  args: { tags: ['web', 'a11y', 'contrast', 'dark-theme', 'focus-ring', 'keyboard', 'design'] },
  render: (args) => (
    <div className="w-60">
      <TagList {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('listitem')).toHaveLength(7);
  }
};

/** An item without tags: nothing renders. */
export const stateItemUntagged: Story = {
  args: { tags: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('list')).toBeNull();
  }
};
