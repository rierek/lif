import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Checkbox } from './checkbox';

const meta = {
  title: 'Atoms/Checkbox',
  component: Checkbox,
  parameters: { layout: 'padded' },
  args: { checked: false, onCheckedChange: fn(), children: 'In progress' }
} satisfies Meta<typeof Checkbox>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A press on the box or on its name asks for the next value; Space does the same on the focused box. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('In progress'));
    await expect(args.onCheckedChange).toHaveBeenLastCalledWith(true);
    canvas.getByRole('checkbox').focus();
    await userEvent.keyboard(' ');
    await expect(args.onCheckedChange).toHaveBeenCalledTimes(2);
  }
};

/** Unchecked, checked, indeterminate (the "All" box with some values unchecked) and disabled. Light and dark carry the same mark. */
export const States: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-1 text-text">
      <li><Checkbox {...args} checked={false}>Unchecked</Checkbox></li>
      <li><Checkbox {...args} checked>Checked</Checkbox></li>
      <li><Checkbox {...args} checked={false} indeterminate>Indeterminate</Checkbox></li>
      <li><Checkbox {...args} checked disabled>Disabled</Checkbox></li>
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const boxes = within(canvasElement).getAllByRole('checkbox');
    await expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true', 'mixed', 'true']);
    await expect(boxes[3]).toHaveAttribute('aria-disabled', 'true');
  }
};

/** A box that keeps its own state, as a menu or popover row does. */
export const Composition: Story = {
  render: function Render(args) {
    const [on, setOn] = useState(true);
    return (
      <Checkbox {...args} checked={on} onCheckedChange={setOn}>
        Shown
      </Checkbox>
    );
  },
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole('checkbox');
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(box);
    await expect(box).toHaveAttribute('aria-checked', 'false');
  }
};
