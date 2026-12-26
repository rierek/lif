import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Toast } from './toast';

const meta = {
  title: 'Molecules/Toast',
  component: Toast,
  parameters: { layout: 'padded' },
  args: { message: 'Moved “Item drawer” to the trash.', onUndo: fn(), undoing: false, onDismiss: fn() }
} satisfies Meta<typeof Toast>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The message with Undo and Dismiss; Undo and Dismiss call the host. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Moved “Item drawer” to the trash.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.onUndo).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismiss).toHaveBeenCalledOnce();
  }
};

/** A message that offers no way back: only Dismiss. */
export const varMessageOnly: Story = {
  render: () => <Toast message="Restored “Item drawer”." onDismiss={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Dismiss' })).toBeVisible();
  }
};

/** A second line under the sentence and one way to look at what it speaks of; on a narrow screen the buttons go under the text. */
export const varDetailAndAction: Story = {
  args: {
    message: '“Item drawer” was not archived: the archive already has a file with its name. Rename or remove that file, then try again.',
    detail: 'archive/demo-t1--item-drawer.md',
    action: { label: 'Open', onClick: fn() }
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('archive/demo-t1--item-drawer.md')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(args.action!.onClick).toHaveBeenCalledOnce();
  }
};

/** Undo is on its way: its button is off, so a second press does nothing. */
export const stateUndoing: Story = {
  args: { undoing: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Undo' })).toBeDisabled();
  }
};

/** The Undo button names its key: the hint u and `aria-keyshortcuts`; the name of the button stays "Undo". */
export const stateWithUndo: Story = {
  play: async ({ canvasElement }) => {
    const undo = within(canvasElement).getByRole('button', { name: 'Undo' });
    await expect(undo).toHaveAttribute('aria-keyshortcuts', 'u');
    await expect(undo.querySelector('kbd')).toHaveTextContent('u');
  }
};
