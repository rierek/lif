import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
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

/** One button with the glyph and the name of the shown view; it opens List and Roadmap. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'View: List' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Roadmap' }));
    await expect(args.onValueChange).toHaveBeenCalledWith('roadmap');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'View: Roadmap' })).toBeVisible());
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
