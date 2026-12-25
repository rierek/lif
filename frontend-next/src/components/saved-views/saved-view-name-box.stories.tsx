import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SavedViewNameBox } from './saved-view-name-box';

const meta = {
  title: 'Molecules/SavedViewNameBox',
  component: SavedViewNameBox,
  parameters: { layout: 'padded' },
  argTypes: { buttons: { control: 'radio', options: ['beside', 'below', 'none'] } },
  args: { label: 'Name of the new view', off: null, onSubmit: fn(async (name: string) => (name === '' ? 'Enter a name.' : undefined)), onCancel: fn() }
} satisfies Meta<typeof SavedViewNameBox>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A rename in the sidebar: the old name selected, no buttons, Enter saves. */
export const varRename: Story = {
  args: { label: 'New name of “Ready”', initial: 'Ready', buttons: 'none' },
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole('textbox', { name: 'New name of “Ready”' });
    await expect(box).toHaveFocus();
    await userEvent.keyboard('Urgent');
    await expect(box).toHaveValue('Urgent');
  }
};

/** A rename in the phone sheet: "Save" and "Cancel" under the box. */
export const varButtonsBelow: Story = { args: { initial: 'Ready', buttons: 'below' }, globals: { viewport: { value: 'phone' } } };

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
