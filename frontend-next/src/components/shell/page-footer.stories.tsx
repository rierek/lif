import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { PageFooter } from './page-footer';

const meta = {
  title: 'Layouts/PageFooter',
  component: PageFooter,
  parameters: { layout: 'fullscreen' },
  args: { children: 'Story-only sample text: the app passes no content yet.' }
} satisfies Meta<typeof PageFooter>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The frame with content: a footer landmark below the page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('contentinfo')).toHaveTextContent('Story-only sample text');
  }
};

/** Without content, as in the app today: nothing renders, so no empty landmark is announced. */
export const stateEmpty: Story = {
  args: { children: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('contentinfo')).toBeNull();
  }
};
