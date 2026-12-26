import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { PairDialog } from './pair-dialog';

const waiting = { step: 'waiting', code: '49217038', url: 'https://lif.example/signin?code=49217038', expires: Date.now() + 272_000 } as const;

const meta = {
  title: 'Organisms/PairDialog',
  component: PairDialog,
  parameters: { layout: 'padded' },
  args: { open: true, view: waiting, onClose: fn(), onNewCode: fn() }
} satisfies Meta<typeof PairDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

const dialog = () => screen.findByRole('dialog', { name: 'Pair a phone' });

/** A code waits: QR code, address, the eight digits and the time left. */
export const Default: Story = {
  play: async () => {
    const box = await dialog();
    await expect(within(box).getByRole('img', { name: 'QR code with the sign-in link' })).toBeVisible();
    await expect(box).toHaveTextContent('open https://lif.example/ and type this code:');
    await expect(within(box).getByTestId('pairing-code')).toHaveTextContent('4921 7038');
    await expect(box).toHaveTextContent(/Works once, for 4:[23]\d more minutes\./);
    // Both buttons of the foot have one size.
    const [copy, cancel] = ['Copy link', 'Cancel'].map((name) => within(box).getByRole('button', { name }).getBoundingClientRect());
    await expect(copy.height).toBe(cancel.height);
    await expect(copy.top).toBe(cancel.top);
  }
};

/** The server knows no address: the code alone. */
export const stateNoAddress: Story = {
  args: { view: { ...waiting, url: '' } },
  play: async () => {
    const box = await dialog();
    await expect(box).toHaveTextContent('Open lif on the phone and type this code.');
    await expect(within(box).queryByRole('img')).toBeNull();
    await expect(within(box).queryByRole('button', { name: 'Copy link' })).toBeNull();
  }
};

/** A phone used the code. */
export const statePaired: Story = {
  args: { view: { step: 'paired', name: "Ada's phone" } },
  play: async ({ args }) => {
    const box = await dialog();
    await expect(box).toHaveTextContent("Ada's phone is paired. To install lif on an iPhone, tap Share there, then Add to Home Screen.");
    await userEvent.click(within(box).getByRole('button', { name: 'Done' }));
    await expect(args.onClose).toHaveBeenCalledOnce();
  }
};

/** Five minutes are over. */
export const stateExpired: Story = {
  args: { view: { step: 'expired' } },
  play: async ({ args }) => {
    const box = await dialog();
    await expect(box).toHaveTextContent('This code has expired.');
    await userEvent.click(within(box).getByRole('button', { name: 'New code' }));
    await expect(args.onNewCode).toHaveBeenCalledOnce();
  }
};

/** Five wrong tries. */
export const stateLocked: Story = {
  args: { view: { step: 'locked' } },
  play: async () => {
    await expect(await dialog()).toHaveTextContent('Too many wrong tries. This code no longer works.');
  }
};

/** The server did not answer. */
export const stateNoAnswer: Story = {
  args: { view: { step: 'silent' } },
  play: async ({ args }) => {
    const box = await dialog();
    await expect(box).toHaveTextContent('The server did not answer.');
    await userEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    await expect(args.onNewCode).toHaveBeenCalledOnce();
  }
};

/** A phone: the dialog fills the screen. */
export const stateOnPhone: Story = {
  globals: { viewport: { value: 'phone' } }
};
