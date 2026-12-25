import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { ViewSwitcher } from './view-switcher';

const meta = {
  title: 'Molecules/ViewSwitcher',
  component: ViewSwitcher,
  parameters: { layout: 'padded' },
  argTypes: { value: { control: 'radio', options: ['list', 'roadmap', 'waves'] } },
  args: { value: 'list', onValueChange: fn() },
  render: function Stateful(args) {
    const [value, setValue] = useState(args.value);
    return (
      <ViewSwitcher
        offerWaves={args.offerWaves}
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

/** With a scope the menu also offers Waves, the children of that item. */
export const stateScoped: Story = {
  args: { offerWaves: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'View: List' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Waves' }));
    await expect(args.onValueChange).toHaveBeenCalledWith('waves');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
