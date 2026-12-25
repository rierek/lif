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

/** In the place of the drawer: "Try again" and "Close" beside "Reload", and Escape closes. */
export const varDrawer: Story = {
  args: { onRetry: fn(async () => {}), onClose: fn() },
  play: async ({ canvasElement, args }) => {
    const alert = within(canvasElement).getByRole('alert');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(alert).getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalledTimes(2);
  }
};
