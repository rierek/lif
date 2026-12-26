import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChevronDown, List, ListTree } from 'lucide-react';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from './button';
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
export const varIcons: Story = {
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
export const varMultiple: Story = {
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

/** The pressed option carries a control of its own, on its ground: it follows the choice. */
export const varAction: Story = {
  args: { action: <Button size="small" icon={ChevronDown} label="Theme menu" /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = () => canvas.getByRole('button', { name: 'Theme menu' }).parentElement!.previousElementSibling;
    await expect(menu()).toHaveAccessibleName('Light');
    await userEvent.click(canvas.getByRole('button', { name: 'Dark' }));
    await expect(menu()).toHaveAccessibleName('Dark');
  }
};

/**
 * A single choice never lets go of its last value. The group is one tab stop (the pressed option until another one had
 * the focus); arrow keys move round the ends, Home and End jump to them.
 */
export const interactionKeyboard: Story = {
  args: { value: ['dark'] },
  render: (args) => (
    <>
      <button type="button">Before</button>
      {meta.render(args)}
      <button type="button">After</button>
    </>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const [light, dark, system] = ['Light', 'Dark', 'System'].map((name) => canvas.getByRole('button', { name }));
    const stops = () => [light, dark, system].filter((b) => b.tabIndex === 0);
    // Without prior focus the pressed option is the only tab stop.
    await expect(stops()).toEqual([dark]);
    canvas.getByRole('button', { name: 'Before' }).focus();
    await userEvent.tab();
    await expect(dark).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(system).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(light).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(system).toHaveFocus();
    await userEvent.keyboard('{Home}');
    await expect(light).toHaveFocus();
    await userEvent.keyboard('{End}');
    await expect(system).toHaveFocus();
    await expect(stops()).toEqual([system]);
    // Tab leaves the group; Shift+Tab comes back to the option focused last.
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'After' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(system).toHaveFocus();
    // A pressed single choice does not let go.
    await userEvent.click(light);
    await userEvent.click(light);
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await expect(light).toHaveAttribute('aria-pressed', 'true');
  }
};
