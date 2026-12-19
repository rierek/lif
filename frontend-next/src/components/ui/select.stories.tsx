import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Select } from './select';

const groups = [
  { label: 'Open', options: [{ value: 'story-1', label: 'Story-only release 1.0' }, { value: 'story-2', label: 'Story-only release 1.1' }] },
  { label: 'Completed', options: [{ value: 'story-0', label: 'Story-only release 0.9' }] }
];

const meta = {
  title: 'Atoms/Select',
  component: Select,
  parameters: { layout: 'padded' },
  args: { label: 'Milestone', groups, value: 'story-1', onValueChange: fn() }
} satisfies Meta<typeof Select>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The chosen value in a field with a chevron; the choices in their groups. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const select = within(canvasElement).getByRole('combobox', { name: 'Milestone' });
    await expect(select).toHaveValue('story-1');
    await expect([...select.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Open', 'Completed']);
  }
};

/** Disabled, and empty: the placeholder shows and the field cannot be used. */
export const States: Story = {
  render: (args) => (
    <div className="flex flex-col gap-2">
      <Select {...args} label="Disabled" disabled />
      <Select {...args} label="Empty" groups={[]} placeholder="No milestones" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: 'Disabled' })).toBeDisabled();
    await expect(canvas.getByRole('combobox', { name: 'Empty' })).toHaveTextContent('No milestones');
  }
};

/** In a page: the field keeps the picked value and calls back with it. */
export const Composition: Story = {
  render: function Stateful(args) {
    const [value, setValue] = useState(args.value);
    return (
      <Select
        {...args}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          args.onValueChange(next);
        }}
      />
    );
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.selectOptions(within(canvasElement).getByRole('combobox'), 'story-0');
    await expect(args.onValueChange).toHaveBeenCalledWith('story-0');
  }
};
