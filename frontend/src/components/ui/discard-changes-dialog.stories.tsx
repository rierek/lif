import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { DiscardChangesDialog } from './discard-changes-dialog';

const meta = {
  title: 'Molecules/DiscardChangesDialog',
  component: DiscardChangesDialog,
  parameters: { layout: 'padded' },
  args: { open: true, title: 'Rate limit per token', onKeep: fn(), onDiscard: fn() },
  argTypes: { stored: { control: 'radio', options: ['text', 'changes'] } }
} satisfies Meta<typeof DiscardChangesDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Asked before a form with changes closes: Keep editing has the focus, Discard is the danger button. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Discard changes?' }, { timeout: 10000 });
    await expect(dialog).toHaveAccessibleDescription('Your changes to “Rate limit per token” are not saved.');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Keep editing' })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));
    await expect(args.onDiscard).toHaveBeenCalled();
  }
};
