import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { WriteNotice } from './write-notice';

const meta = {
  title: 'Molecules/WriteNotice',
  component: WriteNotice,
  parameters: { layout: 'padded' },
  args: { view: { state: 'failed', message: 'invalid tag "Upper": tags must be lowercase' }, onDismiss: fn() }
} satisfies Meta<typeof WriteNotice>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A refused write: the server's message and Dismiss. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const notice = within(canvasElement).getByRole('alert');
    await expect(notice).toHaveTextContent('invalid tag "Upper"');
    await userEvent.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismiss).toHaveBeenCalled();
  }
};

/** The item left the list under a change: the change as text a person can copy. */
export const varGone: Story = {
  args: { view: { state: 'gone', patch: { title: 'Lost words' } } },
  play: async ({ canvasElement }) => {
    const change = within(canvasElement).getByTestId('gone-change');
    await expect(change).toHaveTextContent('Title: Lost words');
    await expect(getComputedStyle(change).userSelect).toBe('text');
  }
};
