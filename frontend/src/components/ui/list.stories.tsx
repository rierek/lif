import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Badge } from './badge';
import { List } from './list';

const meta = {
  title: 'Molecules/List',
  component: List,
  parameters: { layout: 'padded' },
  argTypes: { direction: { control: 'radio', options: ['column', 'row'] } },
  args: { label: 'Attachments', children: ['story-sample.png', 'story-notes.txt'] }
} satisfies Meta<typeof List>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Plain names one below the other (the attachments of an item). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole('list', { name: 'Attachments' });
    await expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['story-sample.png', 'story-notes.txt']);
  }
};

/** Parts side by side, wrapping (the tags of an item as framed badges). */
export const varRow: Story = {
  args: {
    direction: 'row',
    label: 'Tags',
    children: ['web', 'a11y', 'story'].map((tag) => (
      <Badge key={tag} appearance="outline">
        {tag}
      </Badge>
    ))
  },
  play: async ({ canvasElement }) => {
    const [first, second] = within(canvasElement).getAllByRole('listitem');
    await expect(first.getBoundingClientRect().top).toBe(second.getBoundingClientRect().top);
  }
};
