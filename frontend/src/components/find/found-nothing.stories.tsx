import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { FoundNothing } from './found-nothing';

const meta = {
  title: 'Molecules/FoundNothing',
  component: FoundNothing,
  parameters: { layout: 'padded', router: { url: '/items' } },
  args: { state: { ...EMPTY_STATE, search: 'drawer', ready: true }, total: 723, onChange: fn() }
} satisfies Meta<typeof FoundNothing>;
export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A search in the usual places found nothing: the headline, the search text, the places and the number of items searched, then "Search
 * everywhere" and Clear search (also with a filter set).
 */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: 'No items found' })).toBeInTheDocument();
    // The quotation marks of the <q> come from the browser's style, not from the text.
    await expect(canvas.getByText(/Nothing in 723 items matches/)).toHaveTextContent('Nothing in 723 items matches drawer in title, description.');
    await expect(canvas.getAllByRole('button')).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: 'Search everywhere' }));
    await expect(args.onChange).toHaveBeenCalledWith({ ...args.state, searchIn: ['title', 'body', 'meta'] });
    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(args.onChange).toHaveBeenCalledWith({ ...args.state, search: '' });
  }
};

/** A search that looked everywhere: no places to name and no wider search to offer. */
export const varSearchedEverywhere: Story = {
  args: { state: { ...EMPTY_STATE, search: 'drawer', searchIn: ['title', 'body', 'meta'] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Nothing in 723 items matches/)).toHaveTextContent('Nothing in 723 items matches drawer.');
    await expect(canvas.queryByRole('button', { name: 'Search everywhere' })).toBeNull();
  }
};

/** Only filters narrow the view: the sentence names the filters and the one action is the toolbar's reset, Clear all. */
export const varFiltersOnly: Story = {
  args: { state: { ...EMPTY_STATE, ready: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Nothing in 723 items matches the filters.')).toBeInTheDocument();
    await expect(canvas.getAllByRole('button')).toHaveLength(1);
    await expect(canvas.getByRole('button', { name: 'Clear all' })).toBeInTheDocument();
  }
};
