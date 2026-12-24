import type { Meta, StoryObj } from '@storybook/react-vite';
import { Circle, CircleDashed, CircleDot } from 'lucide-react';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Text } from './text';
import { ValueMenu } from './value-menu';

const choices = [
  { value: 'large', label: 'large', glyph: CircleDot },
  { value: 'medium', label: 'medium', glyph: Circle },
  { value: 'small', label: 'small', glyph: CircleDashed }
];

/** The host keeps the value, as the drawer does after a write. */
function Picked(args: Parameters<typeof ValueMenu>[0]) {
  const [value, setValue] = useState(args.value);
  return (
    <ValueMenu
      {...args}
      value={value}
      onPick={(next) => {
        setValue(next);
        args.onPick(next);
      }}
    >
      <Text variant="meta">{value}</Text>
    </ValueMenu>
  );
}

const meta = {
  title: 'Molecules/ValueMenu',
  component: ValueMenu,
  parameters: { layout: 'padded' },
  render: Picked,
  args: { field: 'Size', value: 'medium', choices, onPick: fn(), children: null, appearance: 'ghost', disabled: null },
  argTypes: { appearance: { control: 'radio', options: ['ghost', 'outline'] } }
} satisfies Meta<typeof ValueMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The value as a quiet button in a head line ("Size: medium"); a click opens the values in their order, the current one checked. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Size: medium' });
    await userEvent.click(button);
    const values = await screen.findAllByRole('menuitemradio');
    await expect(values.map((value) => value.textContent)).toEqual(['large', 'medium', 'small']);
    await expect(values[1]).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(values[0]!);
    await expect(args.onPick).toHaveBeenCalledWith('large');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await expect(within(canvasElement).getByRole('button', { name: 'Size: large' })).toBeVisible();
  }
};

/** The framed button of a form field. */
export const varOutline: Story = {
  args: { field: 'Type', appearance: 'outline' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Type: medium' })).toBeVisible();
  }
};

/** Off with a reason: the button keeps the focus, opens nothing and names the reason as tooltip and description. */
export const stateValueOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Size: medium' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAccessibleDescription('The server refuses changes.');
    await userEvent.click(button);
    await expect(screen.queryByRole('menu')).toBeNull();
    await expect(args.onPick).not.toHaveBeenCalled();
  }
};

/** By keyboard: Enter opens, the arrow keys move, Enter picks; Escape closes the list and gives the focus back to the button. */
export const interactionKeyboard: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Size: medium' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    // Base UI highlights the first entry a frame after the menu shows; a key before that is lost.
    await waitFor(() => expect(screen.getAllByRole('menuitemradio')[0]).toHaveFocus());
    await userEvent.keyboard('{End}');
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: 'small' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(args.onPick).toHaveBeenCalledWith('small');
  }
};

/** The host turns the field off while the list is open; on again, the list stays closed. */
function Reconnecting(args: Parameters<typeof ValueMenu>[0]) {
  const [off, setOff] = useState<string | null>(null);
  return (
    <>
      <ValueMenu {...args} disabled={off} />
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
    await userEvent.click(canvas.getByRole('button', { name: 'Size: medium' }));
    await screen.findByRole('menu');
    const toggle = canvas.getByText('Toggle writes');
    toggle.click();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    toggle.click();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Size: medium' })).not.toHaveAttribute('aria-disabled'));
    await expect(screen.queryByRole('menu')).toBeNull();
  }
};
