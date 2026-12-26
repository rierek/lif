import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from './button';
import { PageNotice } from './page-notice';

const meta = {
  title: 'Molecules/PageNotice',
  component: PageNotice,
  parameters: { layout: 'fullscreen' },
  argTypes: { role: { control: 'radio', options: ['status', 'alert'] } },
  args: { children: 'A new version of lif is ready.', actions: <Button appearance="primary">Reload</Button> }
} satisfies Meta<typeof PageNotice>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A new version: the line with its button. */
export const Default: Story = {};

/** Signed out with unsaved text: the red frame, announced at once. */
export const stateSignedOut: Story = {
  args: { danger: true, role: 'alert', children: 'This device is signed out. Copy your text, then sign in.', actions: <Button appearance="primary">Sign in</Button> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Copy your text, then sign in.');
  }
};

/** The install hint of a phone browser. */
export const stateInstallHint: Story = {
  args: { children: 'Add lif to your home screen. Tap Share, then Add to Home Screen.', actions: <Button>Not now</Button> },
  globals: { viewport: { value: 'phone' } }
};
