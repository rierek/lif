import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ConflictBanner } from './conflict-banner';
import { CONFLICT_TEXTS } from './conflict-banner-model';

const meta = {
  title: 'Molecules/ConflictBanner',
  component: ConflictBanner,
  parameters: { layout: 'padded' },
  args: {
    texts: CONFLICT_TEXTS,
    differences: [
      { key: 'title', label: 'Title', disk: 'Expand the drawer to the full width', pending: 'Expand the drawer to the full width of the page' },
      { key: 'body', label: 'Description', disk: 'Let the drawer take the full width.\nClose with Escape.', pending: 'Let the drawer take the full width.\nHide the list.\nClose with Escape.' }
    ],
    onReload: fn(),
    onShowDifferences: fn(),
    onKeepMine: fn()
  }
} satisfies Meta<typeof ConflictBanner>;
export default meta;

type Story = StoryObj<typeof meta>;

/** What happened, that the change is not saved, and Reload, Show differences and Keep mine. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const banner = within(canvasElement).getByTestId('conflict-banner');
    await expect(banner).toHaveTextContent('This item changed on disk since you opened it.');
    await expect(banner).toHaveTextContent('Your change is not saved yet.');
    await userEvent.click(within(banner).getByRole('button', { name: 'Keep mine' }));
    await expect(args.onKeepMine).toHaveBeenCalled();
    await userEvent.click(within(banner).getByRole('button', { name: 'Reload' }));
    await expect(args.onReload).toHaveBeenCalled();
  }
};

/** Show differences opens the fields under the buttons (loaded on the first press): the disk above the person's value, a text of several lines line by line. */
export const interactionShowDifferences: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Show differences' });
    await userEvent.click(toggle);
    await expect(args.onShowDifferences).toHaveBeenCalled();
    const list = await canvas.findByTestId('conflict-differences', {}, { timeout: 10000 });
    await expect(within(list).getByTestId('difference-disk')).toHaveTextContent('Expand the drawer to the full width');
    await expect(within(list).getByTestId('difference-pending')).toHaveTextContent('of the page');
    await expect(list).toHaveTextContent('Hide the list.');
    await expect(canvas.getByRole('button', { name: 'Hide differences' })).toHaveAttribute('aria-expanded', 'true');
  }
};
