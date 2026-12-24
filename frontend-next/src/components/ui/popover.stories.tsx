import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Popover, PopoverHeading, PopoverRow } from './popover';

const picked = fn();

const meta = {
  title: 'Molecules/Popover',
  component: Popover,
  parameters: { layout: 'padded' },
  args: {
    label: 'Tags',
    disabled: null,
    children: (close: () => void) => (
      <>
        <PopoverHeading>Remove a tag</PopoverHeading>
        <PopoverRow
          detail={2}
          onClick={() => {
            close();
            picked('web');
          }}
        >
          web
        </PopoverRow>
      </>
    )
  }
} satisfies Meta<typeof Popover>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A button that opens a panel with a heading and rows; a row that ends the job closes it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Tags' }));
    await userEvent.click(await screen.findByRole('button', { name: /web/ }));
    await expect(picked).toHaveBeenCalledWith('web');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};

/** Off with a reason: the button keeps the focus and opens nothing. */
export const stateOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Tags' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAccessibleDescription('The server refuses changes.');
    await userEvent.click(button);
    await expect(screen.queryByRole('dialog')).toBeNull();
  }
};

/** The host turns the button off while the panel is open; on again, the panel stays closed. */
function Reconnecting(args: Parameters<typeof Popover>[0]) {
  const [off, setOff] = useState<string | null>(null);
  return (
    <>
      <Popover {...args} disabled={off} />
      <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => setOff(off === null ? 'The server refuses changes.' : null)}>
        Toggle writes
      </button>
    </>
  );
}

/** Off closes an open panel for good: it does not come back by itself when the button is on again. */
export const interactionOffWhileOpen: Story = {
  render: Reconnecting,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }));
    await screen.findByRole('dialog');
    const toggle = canvas.getByText('Toggle writes');
    toggle.click();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    toggle.click();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Tags' })).not.toHaveAttribute('aria-disabled'));
    await expect(screen.queryByRole('dialog')).toBeNull();
  }
};

/** By keyboard: Enter opens with the focus inside; Escape closes and gives the focus back to the button. */
export const interactionKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Tags' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    const row = await screen.findByRole('button', { name: /web/ });
    await waitFor(() => expect(row).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  }
};
