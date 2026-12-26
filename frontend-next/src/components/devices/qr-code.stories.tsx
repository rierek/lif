import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { QrCode } from './qr-code';

const meta = {
  title: 'Atoms/QrCode',
  component: QrCode,
  parameters: { layout: 'padded' },
  args: { value: 'https://lif.example/signin?code=49217038', label: 'QR code with the sign-in link' }
} satisfies Meta<typeof QrCode>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Black modules on white, with the quiet zone, in both themes. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const code = within(canvasElement).getByRole('img', { name: 'QR code with the sign-in link' });
    const channels = (color: string) => color.match(/\d+/g);
    await expect(channels(getComputedStyle(code).backgroundColor)).toEqual(['255', '255', '255']);
    await expect(channels(getComputedStyle(code.querySelector('path')!).fill)).toEqual(['0', '0', '0']);
  }
};
