import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Alert } from './alert';
import { Button } from './button';

const meta = {
  title: 'Molecules/Alert',
  component: Alert,
  parameters: { layout: 'padded' },
  args: { children: 'invalid search query: unexpected end of input' },
  argTypes: { appearance: { control: 'radio', options: ['inline', 'banner'] }, tone: { control: 'radio', options: ['danger', 'warning'] } }
} satisfies Meta<typeof Alert>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A failure message, announced as it appears. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(String(args.children));
  }
};

/** A banner: a framed box with a heading, the message and buttons, for a message the person acts on (a refused write). */
export const varBanner: Story = {
  args: { appearance: 'banner', heading: 'The change was not saved.', actions: <Button appearance="outline">Dismiss</Button> },
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('alert');
    await expect(alert).toHaveTextContent('The change was not saved.');
    await expect(within(alert).getByRole('button', { name: 'Dismiss' })).toBeVisible();
  }
};

/** A warning banner: a choice the person must make (a conflict), with more content under the buttons. */
export const varBannerWarning: Story = {
  args: { appearance: 'banner', tone: 'warning', heading: 'This item changed on disk since you opened it.', children: 'Your change is not saved yet.', details: 'On disk: draft' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('On disk: draft');
  }
};
