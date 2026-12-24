import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { Toast } from './toast';
import { ToastRegion } from './toast-region';

const meta = {
  title: 'Layouts/ToastRegion',
  component: ToastRegion,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof ToastRegion>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The region is a live region that is there before any message, and empty: it takes no room and shows nothing. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByRole('status');
    await expect(region).toBeEmptyDOMElement();
  }
};

/** A message in the region: the Toast stands in the bottom corner, inside the live region. */
export const varWithToast: Story = {
  render: () => (
    <>
      <ToastRegion />
      <Toast message="Moved “Item drawer” to the trash." onUndo={fn()} onDismiss={fn()} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByRole('status');
    await expect(await within(region).findByText('Moved “Item drawer” to the trash.')).toBeVisible();
  }
};
