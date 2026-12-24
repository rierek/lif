import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SearchBox } from './search-box';

const meta = {
  title: 'Molecules/SearchBox',
  component: SearchBox,
  parameters: { layout: 'padded' },
  args: { onFind: fn(), onPreload: fn() }
} satisfies Meta<typeof SearchBox>;
export default meta;

type Story = StoryObj<typeof meta>;

/** At desk and tablet width: as wide as a search field, the key at its end. */
export const Default: Story = {};

/** On a phone it fills the room it is given and shows no key. */
export const statePhone: Story = {
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('kbd')).not.toBeVisible();
  }
};

/** A press opens with no text; a typed character opens with that character, and `:` with none. */
export const interactionTyping: Story = {
  play: async ({ canvasElement, args }) => {
    const box = within(canvasElement).getByRole('button', { name: 'Find an item or action' });
    await userEvent.click(box);
    await expect(args.onFind).toHaveBeenLastCalledWith('', undefined);
    await userEvent.keyboard('s');
    await expect(args.onFind).toHaveBeenLastCalledWith('s', undefined);
    await userEvent.keyboard(':');
    await expect(args.onFind).toHaveBeenLastCalledWith('', undefined);
  }
};
