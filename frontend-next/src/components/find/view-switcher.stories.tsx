import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ViewSwitcher } from './view-switcher';

const meta = {
  title: 'Molecules/ViewSwitcher',
  component: ViewSwitcher,
  parameters: { layout: 'padded' },
  argTypes: { value: { control: 'radio', options: ['list', 'roadmap'] } },
  args: { value: 'list', onValueChange: fn() },
  render: function Stateful(args) {
    const [value, setValue] = useState(args.value);
    return (
      <ViewSwitcher
        value={value}
        onValueChange={(next) => {
          setValue(next);
          args.onValueChange(next);
        }}
      />
    );
  }
} satisfies Meta<typeof ViewSwitcher>;
export default meta;

type Story = StoryObj<typeof meta>;

/** List or Roadmap, as two icon options. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Roadmap' }));
    await expect(args.onValueChange).toHaveBeenCalledWith('roadmap');
    await expect(canvas.getByRole('button', { name: 'Roadmap' })).toHaveAttribute('aria-pressed', 'true');
  }
};
