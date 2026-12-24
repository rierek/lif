import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
// Loaded with the story file, so the message is there at once: a test must not wait for the transform.
import '@/components/ui/toast';
import { SavedViewMessage } from './saved-view-message';
import { say } from './store';

const meta = {
  title: 'Molecules/SavedViewMessage',
  component: SavedViewMessage,
  parameters: { layout: 'padded' },
  beforeEach: () => {
    say('Saved “Ready”.', fn());
    return () => say(null);
  }
} satisfies Meta<typeof SavedViewMessage>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Undo takes the message with it: it cannot be pressed twice. */
export const interactionUndo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Undo' }));
    await expect(canvas.queryByText('Saved “Ready”.')).toBeNull();
  }
};
