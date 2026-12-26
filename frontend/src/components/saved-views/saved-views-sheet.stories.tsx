import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startWorkflowStore } from '@/lib/workflow';
import { resetViews } from '@/testing/fake-client';
import { SavedViewsSheet } from './saved-views-sheet';

const meta = {
  title: 'Organisms/SavedViewsSheet',
  component: SavedViewsSheet,
  parameters: { layout: 'fullscreen', router: { url: '/items' } },
  globals: { viewport: { value: 'phone' } },
  beforeEach: () => {
    resetViews();
    return startWorkflowStore(client);
  },
  args: { open: true, onOpenChange: fn() }
} satisfies Meta<typeof SavedViewsSheet>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const interactionOpen: Story = {
  play: async ({ args }) => {
    const sheet = await within(document.body).findByRole('dialog', { name: 'Views' });
    await expect(await within(sheet).findByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(await within(sheet).findByRole('link', { name: 'Roadmap' }));
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  }
};
