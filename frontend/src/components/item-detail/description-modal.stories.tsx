import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { DescriptionModal } from './description-modal';

const meta = {
  title: 'Organisms/DescriptionModal',
  component: DescriptionModal,
  parameters: { layout: 'padded' },
  args: {
    title: 'Item drawer',
    source: '## Story-only description\n\nThe whole text in a wide dialog with a reading width.',
    loaded: new Set<string>(),
    onLoad: fn(),
    onClose: fn(),
    returnTo: { current: null }
  }
} satisfies Meta<typeof DescriptionModal>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The whole description in a dialog named after the item. */
export const Default: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer: description' });
    await expect(dialog).toHaveTextContent('reading width');
  }
};
