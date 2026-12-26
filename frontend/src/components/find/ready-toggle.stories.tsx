import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ReadyToggle } from './ready-toggle';

const meta = {
  title: 'Molecules/ReadyToggle',
  component: ReadyToggle,
  parameters: { layout: 'padded' },
  args: { on: false, onChange: fn() },
  render: function Stateful(args) {
    const [on, setOn] = useState(args.on);
    return (
      <ReadyToggle
        on={on}
        onChange={(next) => {
          setOn(next);
          args.onChange(next);
        }}
      />
    );
  }
} satisfies Meta<typeof ReadyToggle>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Off: a ghost button with the glyph and the word. A press turns it on. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Ready' });
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    await expect(args.onChange).toHaveBeenCalledWith(true);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
};

/** On: the brand tint and a ring. */
export const stateReadyOn: Story = { args: { on: true } };
