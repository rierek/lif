import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Breadcrumb } from './breadcrumb';

const select = fn();

const meta = {
  title: 'Molecules/Breadcrumb',
  component: Breadcrumb,
  parameters: { layout: 'padded' },
  args: {
    label: 'Ancestors',
    items: [
      { id: 'story-1', label: 'Story-only milestone', onSelect: () => select('story-1') },
      { id: 'story-2', label: 'story-2' }
    ]
  }
} satisfies Meta<typeof Breadcrumb>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The outermost step first, each followed by a slash; a step without an action is plain text. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Ancestors' });
    await expect(within(nav).getAllByRole('listitem')).toHaveLength(2);
    await expect(within(nav).getAllByRole('button')).toHaveLength(1);
  }
};

/** A long step wraps flush left within its line; its hit area stays on its own lines, clear of the rows above and below. */
export const varLongStep: Story = {
  args: { items: [{ id: 'story-1', label: 'A story-only milestone whose long title wraps onto a second line', onSelect: fn() }] },
  decorators: [
    (Story) => (
      <div className="w-48">
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button');
    const box = button.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(button);
    const lines = [...range.getClientRects()];
    await expect(new Set(lines.map((line) => Math.round(line.top))).size).toBeGreaterThan(1);
    for (const line of lines) await expect(Math.abs(line.left - box.left)).toBeLessThanOrEqual(0.5);
    await expect(document.elementFromPoint(box.left + 4, box.bottom + 2)).not.toBe(button);
    await expect(document.elementFromPoint(box.left + 4, box.top - 2)).not.toBe(button);
  }
};

/** Choosing a step runs its action. */
export const interactionSelect: Story = {
  play: async ({ canvasElement }) => {
    select.mockClear();
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Story-only milestone' }));
    await expect(select).toHaveBeenCalledWith('story-1');
  }
};
