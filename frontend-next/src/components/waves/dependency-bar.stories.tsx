import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { DependencyBar } from './dependency-bar';

const from = 'Book the town hall';
const to = 'Sign up the food stalls';

const meta = {
  title: 'Molecules/DependencyBar',
  component: DependencyBar,
  parameters: { layout: 'padded' },
  args: { state: { kind: 'drawing', from }, onDraw: fn(), onRemove: fn(), onCancel: fn(), onClose: fn() }
} satisfies Meta<typeof DependencyBar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Drawing has begun: the blocker is chosen, the item that waits is not. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTitle('“Book the town hall” blocks … Choose the item that waits.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Draw' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalled();
  }
};

/** A card is aimed at: what drawing there says, and "Draw". */
export const stateTarget: Story = {
  args: { state: { kind: 'drawing', from, over: { title: to, verdict: 'draw' } } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTitle('“Sign up the food stalls” waits for “Book the town hall”.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Draw' }));
    await expect(args.onDraw).toHaveBeenCalled();
  }
};

/** The card aimed at is one the blocker waits for: drawing would close a loop, the server has the last word. */
export const stateLoop: Story = {
  args: { state: { kind: 'drawing', from: to, over: { title: from, verdict: 'loop' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTitle('“Book the town hall” waiting for “Sign up the food stalls” would make a loop.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Draw' })).toBeEnabled();
  }
};

/** The link stands already: nothing to draw. */
export const stateExists: Story = {
  args: { state: { kind: 'drawing', from, over: { title: to, verdict: 'exists' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTitle('“Sign up the food stalls” already waits for “Book the town hall”.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Draw' })).toBeNull();
  }
};

/** A wide bar keeps the buttons right behind the sentence. */
export const stateWide: Story = {
  args: { state: { kind: 'drawing', from, over: { title: to, verdict: 'draw' } } },
  decorators: [
    (Story) => (
      <div style={{ width: 1100 }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvas }) => {
    const sentence = canvas.getByTitle(/ waits for /).getBoundingClientRect();
    const draw = canvas.getByRole('button', { name: 'Draw' }).getBoundingClientRect();
    await expect(draw.left - sentence.right).toBeLessThanOrEqual(16);
    await expect(draw.left).toBeGreaterThanOrEqual(sentence.right);
  }
};

/** An arrow is selected. */
export const stateSelected: Story = {
  args: { state: { kind: 'selected', from, to, lifted: false } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTitle('“Book the town hall” blocks “Sign up the food stalls”.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }));
    await expect(args.onRemove).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalled();
  }
};

/** A lifted arrow says what items inside the two do: there is nothing to remove here. */
export const stateLifted: Story = {
  args: { state: { kind: 'selected', from, to, lifted: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTitle(/^Items inside “Book the town hall” block items inside .* Open one of them to change it\.$/)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Remove' })).toBeNull();
  }
};

/** Writes are off: "Remove" is off with the reason. */
export const stateOff: Story = {
  args: { state: { kind: 'selected', from, to, lifted: false, off: 'The server refuses changes.' } },
  play: async ({ canvas }) => {
    const remove = canvas.getByRole('button', { name: 'Remove' });
    await expect(remove).toBeDisabled();
    await expect(remove).toHaveAttribute('title', 'The server refuses changes.');
  }
};

/** The change is on its way. */
export const stateSaving: Story = {
  args: { state: { kind: 'saving' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Saving…')).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  }
};

/** Beside the drawer on a small window the sentence takes more lines, each long title ends in an ellipsis of its own and the buttons go below. */
export const stateNarrow: Story = {
  args: { state: { kind: 'drawing', from: 'Draw the floor plan with every stall, the stage and the two exits', over: { title: to, verdict: 'draw' } } },
  decorators: [
    (Story) => (
      <div style={{ width: 268 }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvas }) => {
    const sentence = canvas.getByTitle(/ waits for /);
    // Both titles and the verb show: nothing is clamped away, and each title has its width.
    await expect(sentence.scrollHeight).toBeLessThanOrEqual(sentence.clientHeight + 1);
    for (const title of sentence.querySelectorAll('span')) await expect(title.getBoundingClientRect().width).toBeGreaterThan(100);
    for (const name of ['Draw', 'Cancel']) await expect(canvas.getByRole('button', { name }).getBoundingClientRect().top).toBeGreaterThanOrEqual(sentence.getBoundingClientRect().bottom);
  }
};
