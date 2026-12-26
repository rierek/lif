import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { LoadFailed } from './load-failed';

const meta = {
  title: 'Molecules/LoadFailed',
  component: LoadFailed,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof LoadFailed>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One line about the part that did not arrive, and "Reload". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('alert');
    await expect(alert).toHaveTextContent('A part of the page could not be loaded.');
    await expect(within(alert).getByRole('button', { name: 'Reload' })).toBeVisible();
  }
};

/**
 * In the place of the drawer: the item's title and the reason, "Try again" and "Close" (Escape closes too); "Reload" joins them once
 * "Try again" has failed.
 */
export const varDrawer: Story = {
  args: { drawer: { title: 'Print the poster', slot: null, onRetry: fn(async () => {}), onClose: fn() } },
  play: async ({ args }) => {
    // As a sheet it stands at the end of the page, beside the app's root.
    const alert = within(document.body).getByRole('alert');
    await expect(within(alert).getByRole('button', { name: 'Try again' })).toHaveFocus();
    await expect(alert).toHaveTextContent('“Print the poster” could not be opened.');
    await expect(within(alert).queryByRole('button', { name: 'Reload' })).toBeNull();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await expect(args.drawer!.onRetry).toHaveBeenCalledOnce();
    await expect(await within(alert).findByRole('button', { name: 'Reload' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(alert).getByRole('button', { name: 'Close' }));
    await expect(args.drawer!.onClose).toHaveBeenCalledTimes(2);
  }
};
