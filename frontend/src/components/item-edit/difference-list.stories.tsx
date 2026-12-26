import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { CONFLICT_TEXTS } from './conflict-banner-model';
import { DifferenceList } from './difference-list';
import { MAX_COMPARED_LINES } from './line-diff';

const meta = {
  title: 'Molecules/DifferenceList',
  component: DifferenceList,
  parameters: { layout: 'padded' },
  args: {
    texts: CONFLICT_TEXTS,
    differences: [
      { key: 'title', label: 'Title', disk: 'Expand the drawer', pending: 'Expand the drawer to the full width' },
      { key: 'tags', label: 'Tags', disk: 'web', pending: 'web, a11y' }
    ]
  }
} satisfies Meta<typeof DifferenceList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Each field: its label, the value on disk, then the person's below it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByTestId('conflict-difference');
    await expect(rows).toHaveLength(2);
    await expect(within(rows[0]!).getByTestId('difference-disk')).toHaveTextContent('Expand the drawer');
    await expect(within(rows[0]!).getByTestId('difference-pending')).toHaveTextContent('to the full width');
  }
};

/** A text of several lines compares line by line; past the cap it is cut, and the view says so. */
export const varLines: Story = {
  args: {
    differences: [
      {
        key: 'body',
        label: 'Description',
        disk: Array.from({ length: MAX_COMPARED_LINES + 5 }, (_, i) => `line ${i}`).join('\n'),
        pending: Array.from({ length: MAX_COMPARED_LINES + 5 }, (_, i) => (i === 1 ? 'changed' : `line ${i}`)).join('\n')
      }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('changed')).toBeVisible();
    await expect(canvas.getByText(CONFLICT_TEXTS.cut)).toBeVisible();
  }
};
