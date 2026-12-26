import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { CopyByHandDialog } from './copy-by-hand-dialog';

const TEXT = 'beans-m1z8 - Rate limit per token\n';

const meta = {
  title: 'Molecules/CopyByHandDialog',
  component: CopyByHandDialog,
  parameters: { layout: 'padded' },
  args: { open: true, text: TEXT, what: 'the ID and title of “Rate limit per token”', onClose: fn() }
} satisfies Meta<typeof CopyByHandDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The clipboard was refused: the whole text is selected, ready to copy by hand. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Copy by hand' }, { timeout: 10000 });
    const box = within(dialog).getByRole<HTMLTextAreaElement>('textbox', { name: 'Text to copy' });
    await waitFor(() => expect(box).toHaveFocus());
    await expect([box.selectionStart, box.selectionEnd]).toEqual([0, TEXT.length]);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalled();
  }
};
