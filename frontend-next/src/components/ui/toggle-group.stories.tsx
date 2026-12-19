import type { Meta, StoryObj } from '@storybook/react-vite';
import { List, ListTree } from 'lucide-react';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ToggleGroup } from './toggle-group';

const meta = {
  title: 'Molecules/ToggleGroup',
  component: ToggleGroup,
  parameters: { layout: 'padded' },
  args: {
    label: 'Theme',
    options: [
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' },
      { value: 'system', label: 'System' }
    ],
    value: ['light'],
    onValueChange: fn()
  },
  render: function Stateful(args) {
    const [value, setValue] = useState(args.value);
    return (
      <ToggleGroup
        {...args}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          args.onValueChange(next);
        }}
      />
    );
  }
} satisfies Meta<typeof ToggleGroup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A single choice: one option is pressed, its look is a grey wash. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Dark' }));
    await expect(args.onValueChange).toHaveBeenLastCalledWith(['dark']);
    await expect(canvas.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'false');
  }
};

/** Icon options: the label is the name and the tooltip of each; the pressed one has a wash and an inset ring. */
export const Variant_Icons: Story = {
  args: {
    label: 'View',
    options: [
      { value: 'list', label: 'List', icon: List },
      { value: 'tree', label: 'Tree', icon: ListTree }
    ],
    value: ['list']
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(canvas.getByRole('button', { name: 'List' })).boxShadow).not.toBe('none');
    await expect(getComputedStyle(canvas.getByRole('button', { name: 'Tree' })).boxShadow).toBe('none');
  }
};

/** Several switches at once (`multiple`): each one toggles on its own. */
export const Variant_Multiple: Story = {
  args: {
    label: 'Blocked or blocking',
    multiple: true,
    options: [
      { value: 'blocked', label: 'Blocked' },
      { value: 'blocking', label: 'Blocking' }
    ],
    value: []
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const blocked = canvas.getByRole('button', { name: 'Blocked' });
    const width = blocked.getBoundingClientRect().width;
    await userEvent.click(blocked);
    await userEvent.click(canvas.getByRole('button', { name: 'Blocking' }));
    await expect(args.onValueChange).toHaveBeenLastCalledWith(['blocked', 'blocking']);
    // A pressed text option turns bold and keeps its width.
    await expect(getComputedStyle(blocked).fontWeight).toBe('600');
    await expect(blocked.getBoundingClientRect().width).toBe(width);
  }
};

/** A single choice never lets go of its last value; arrow keys move between the options. */
export const Interaction_Keyboard: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const light = canvas.getByRole('button', { name: 'Light' });
    await userEvent.click(light);
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('button', { name: 'Dark' })).toHaveFocus();
  }
};
