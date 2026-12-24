import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SavedViewNameBox } from './saved-view-name-box';

const meta = {
  title: 'Molecules/SavedViewNameBox',
  component: SavedViewNameBox,
  parameters: { layout: 'padded' },
  args: { label: 'Name of the new view', off: null, onSubmit: fn(async (name: string) => (name === '' ? 'Enter a name.' : undefined)), onCancel: fn() }
} satisfies Meta<typeof SavedViewNameBox>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const stateOff: Story = { args: { off: 'The server refuses changes.' } };

export const interactionRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole('textbox', { name: 'Name of the new view' });
    await expect(box).toHaveFocus();
    await userEvent.keyboard('   {Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Enter a name.');
    await expect(box).toHaveValue('   ');
    await expect(box).toHaveFocus();
    await userEvent.keyboard('a');
    await expect(canvas.queryByRole('alert')).toBeNull();
  }
};

export const interactionKeys: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox'), '  Release  {Enter}');
    await expect(args.onSubmit).toHaveBeenCalledWith('Release');
    await userEvent.keyboard('{Escape}');
    await expect(args.onCancel).toHaveBeenCalledOnce();
  }
};
