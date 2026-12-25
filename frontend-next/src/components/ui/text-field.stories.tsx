import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { TextField, type TextFieldProps } from './text-field';

/** The host keeps the text, as a form does. */
function Typed(args: TextFieldProps) {
  const [value, setValue] = useState(args.value);
  return (
    <TextField
      {...args}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        args.onValueChange(next);
      }}
    />
  );
}

const meta = {
  title: 'Atoms/TextField',
  component: TextField,
  parameters: { layout: 'padded' },
  render: Typed,
  args: { value: 'Expand the drawer', onValueChange: fn(), 'aria-label': 'Title' }
} satisfies Meta<typeof TextField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One line: the text, and every change goes to the host. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const box = within(canvasElement).getByRole('textbox', { name: 'Title' });
    await userEvent.type(box, '!');
    await expect(box).toHaveValue('Expand the drawer!');
    await expect(args.onValueChange).toHaveBeenLastCalledWith('Expand the drawer!');
  }
};

/** With `rows`: a text area for text of several lines. */
export const Variants: Story = {
  args: { rows: 4, value: 'All the work is done.\nThe tests pass.', 'aria-label': 'Summary' },
  play: async ({ canvasElement }) => {
    const area = within(canvasElement).getByRole('textbox', { name: 'Summary' });
    await expect(area.tagName).toBe('TEXTAREA');
    await expect(area).toHaveAttribute('rows', '4');
  }
};

/**
 * Off: the box keeps its text and the focus, takes no typing and says so. Opened on request: it takes the focus with the text
 * selected. Read only with `stretch`: looks as usual, takes no typing and fills the height its flex column leaves.
 */
export const States: Story = {
  render: function States(args) {
    return (
      <div className="grid gap-3">
        <Typed {...args} aria-label="Off" disabled />
        <Typed {...args} aria-label="Opened" autoFocus />
        <div className="flex h-60 flex-col">
          <Typed {...args} aria-label="Read only" rows={4} readOnly stretch />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opened = canvas.getByRole('textbox', { name: 'Opened' });
    await expect(opened).toHaveFocus();
    await expect([opened as HTMLInputElement].map((box) => [box.selectionStart, box.selectionEnd])).toEqual([[0, 'Expand the drawer'.length]]);
    const off = canvas.getByRole('textbox', { name: 'Off' });
    await expect(off).toHaveAttribute('aria-disabled', 'true');
    await userEvent.type(off, 'x');
    await expect(off).toHaveValue('Expand the drawer');
    await expect(off).toHaveFocus();
    const read = canvas.getByRole('textbox', { name: 'Read only' });
    await expect(read).toHaveAttribute('readonly');
    await expect(read).not.toHaveAttribute('aria-disabled');
    await userEvent.type(read, 'x');
    await expect(read).toHaveValue('Expand the drawer');
    await expect(read.getBoundingClientRect().height).toBe(read.parentElement!.getBoundingClientRect().height);
  }
};
