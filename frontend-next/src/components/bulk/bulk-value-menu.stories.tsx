import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { BulkValueMenu } from './bulk-value-menu';

const meta = {
  title: 'Molecules/BulkValueMenu',
  component: BulkValueMenu,
  parameters: { layout: 'padded' },
  args: {
    label: 'Size',
    choices: [{ value: 'large' }, { value: 'medium' }, { value: 'small' }],
    total: 3,
    changes: (value: string) => (value === 'medium' ? 0 : 2),
    disabled: null,
    onPick: fn()
  }
} satisfies Meta<typeof BulkValueMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Each value says how many of the checked items it changes and how many have it; a value every item has cannot be picked. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Size' }));
    const values = await screen.findAllByRole('menuitem');
    await expect(values.map((value) => value.textContent)).toEqual(['largechanges 2 · already 1', 'mediumchanges 0 · already 3', 'smallchanges 2 · already 1']);
    await expect(values[1]).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(values[0]!);
    await expect(args.onPick).toHaveBeenCalledWith('large');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** Off with a reason: no list opens. */
export const stateOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Size' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    await expect(screen.queryByRole('menu')).toBeNull();
  }
};

/** The host turns the field off while the list is open; on again, the list stays closed. */
function Reconnecting(args: Parameters<typeof BulkValueMenu>[0]) {
  const [off, setOff] = useState<string | null>(null);
  return (
    <>
      <BulkValueMenu {...args} disabled={off} />
      <button type="button" onClick={() => setOff(off === null ? 'The server refuses changes.' : null)}>
        Toggle writes
      </button>
    </>
  );
}

/** Off closes an open list for good: it does not come back by itself when the field is on again. */
export const interactionOffWhileOpen: Story = {
  render: Reconnecting,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Size' }));
    await screen.findByRole('menu');
    const toggle = canvas.getByText('Toggle writes');
    toggle.click();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    toggle.click();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Size' })).not.toHaveAttribute('aria-disabled'));
    await expect(screen.queryByRole('menu')).toBeNull();
  }
};
