import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { TaskNote } from './task-note';

const meta = {
  title: 'Molecules/TaskNote',
  component: TaskNote,
  parameters: { layout: 'padded' },
  args: { error: 'The description changed meanwhile; it now shows the current text.', ground: 'bg-drawer' },
  argTypes: { ground: { control: 'radio', options: ['bg-drawer', 'bg-modal'] } }
} satisfies Meta<typeof TaskNote>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A tick that was taken back: the reason is announced. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('The description changed meanwhile');
  }
};

/** Why the boxes are off, as a muted line. */
export const stateOff: Story = {
  args: { error: undefined, off: 'Task boxes are off. The server refuses changes.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('alert')).toBeNull();
    await expect(within(canvasElement).getByTestId('tasks-off')).toBeVisible();
  }
};
