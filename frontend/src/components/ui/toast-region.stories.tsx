import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { PageNotice } from './page-notice';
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

/** A message and a page notice share the foot of the window: one above the other, so Undo stays reachable. */
export const varWithNotice: Story = {
  render: () => (
    <>
      <ToastRegion />
      <PageNotice>A new version of lif is ready.</PageNotice>
      <Toast message="Moved “Item drawer” to the trash." onUndo={fn()} onDismiss={fn()} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const undo = await canvas.findByRole('button', { name: 'Undo' });
    const notice = await canvas.findByText('A new version of lif is ready.');
    await waitFor(() => expect(undo.getBoundingClientRect().bottom).toBeLessThanOrEqual(notice.getBoundingClientRect().top));
    // The room the page keeps for the notices.
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--notices-cover')).toMatch(/px$/));
  }
};
