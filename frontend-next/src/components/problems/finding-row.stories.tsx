import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { describe } from '@/lib/problems';
import { BROKEN_LINK, CONFLICTED_FILE, REDUNDANT } from '@/testing/problems';
import { FindingRow } from './finding-row';

const context = { rows: new Map(), takesNoParent: () => false, allowedParents: () => [] };

const meta = {
  title: 'Molecules/FindingRow',
  component: FindingRow,
  parameters: { layout: 'padded' },
  args: { problem: describe(BROKEN_LINK, context), nav: { href: (id: string) => `#${id}`, open: fn() }, onFix: fn() }
} satisfies Meta<typeof FindingRow>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An error: the item by title and ID, what is wrong and the way out. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const row = within(canvasElement);
    await expect(row.getByRole('link', { name: 'Rate limit' })).toHaveAttribute('href', '#demo-t1');
    await userEvent.click(row.getByRole('button', { name: /^Remove link:/ }));
    await expect(args.onFix).toHaveBeenCalledWith({ kind: 'unlink', link: expect.objectContaining({ owner: 'demo-t1' }) });
  }
};

/** A warning has its own glyph. */
export const varWarning: Story = { args: { problem: describe(REDUNDANT, context) } };

/** A file that cannot be read offers no write, only its path. */
export const varNoWrite: Story = {
  args: { problem: describe(CONFLICTED_FILE, context) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /^Copy path: demo-k2--login\.md/ })).toBeEnabled();
  }
};

/** The declaring item takes no write: the button is off and the reason stands under the sentence. */
export const stateOff: Story = {
  args: { off: '“Rate limit” is archived. Unarchive it to change it.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /^Remove link:/ })).toBeDisabled();
  }
};

/** The write is on its way. */
export const stateSaving: Story = {
  args: { saving: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /^Removing…:/ })).toBeDisabled();
  }
};

/** Under 40rem the button stands under the sentence. */
export const stateNarrow: Story = { globals: { viewport: { value: 'phone' } } };
