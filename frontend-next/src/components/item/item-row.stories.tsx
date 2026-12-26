import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { itemActions } from '@/lib/interactions';
import { items, tree } from '@/testing/items';
import { ItemRow } from './item-row';

const scope = fn();

const meta = {
  title: 'Organisms/ItemRow',
  component: ItemRow,
  parameters: { layout: 'padded' },
  // A list row sits in a grid, a tree row in a treegrid (`parameters.grid`).
  decorators: [
    (Story, { parameters }) => (
      <div role={parameters.grid ?? 'grid'} aria-label="Items" className="max-w-4xl">
        <Story />
      </div>
    )
  ],
  args: { row: items[1], progress: { completed: 0, total: 3, percent: 0 }, actions: itemActions(items[1].id, { title: items[1].title, scope }), onOpen: fn() }
} satisfies Meta<typeof ItemRow>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One row of a list: type, title, ID, status, progress and the kebab menu. Click or Enter opens the item. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const row = within(canvasElement).getByRole('row');
    await expect(row).not.toHaveAttribute('aria-level');
    row.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledWith(items[1].id);
  }
};

/** The sample items as a tree, depth 0 to 3: guide lines, long titles that truncate (the full title is the tooltip), done rows dimmed, the third row current. */
export const varTree: Story = {
  parameters: { grid: 'treegrid' },
  render: ({ onOpen }) => (
    <>
      {tree.map(({ row, depth, progress }, index) => (
        <ItemRow key={row.id} row={row} level={depth} progress={progress} expanded={progress ? true : undefined} onToggle={progress ? fn() : undefined} current={index === 2} onOpen={onOpen} />
      ))}
    </>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByRole('row')).toHaveLength(items.length));
    await expect(Math.max(...canvas.getAllByRole('row').map((row) => Number(row.getAttribute('aria-level'))))).toBe(4);
    await expect(canvas.getAllByRole('row').filter((row) => row.getAttribute('aria-current') === 'true')).toHaveLength(1);
    const long = items.find((item) => item.title.startsWith('Collect every'))!;
    await expect(canvas.getByTitle(long.title)).toHaveClass('truncate');
    await userEvent.click(canvas.getByTitle(long.id));
    await expect(args.onOpen).toHaveBeenCalledWith(long.id);
  }
};

/** An ID longer than its cell: the prefix ends in an ellipsis, the part after the configured prefix stays; the full ID is the tooltip and the status cell keeps its place. */
export const varLongId: Story = {
  args: { row: { ...items[1], id: 'sproutling-feature-0042-a-very-long-identifier' } },
  play: async ({ canvasElement, args }) => {
    const cell = within(canvasElement).getByTitle(args.row.id);
    const prefix = cell.querySelector<HTMLElement>('[aria-hidden] > span')!;
    await expect(prefix.scrollWidth).toBeGreaterThan(prefix.clientWidth);
    const status = within(canvasElement).getByRole('row').querySelector<HTMLElement>('[data-slot="status-name"]');
    await expect(cell.getBoundingClientRect().right).toBeLessThanOrEqual(status!.getBoundingClientRect().left);
  }
};

/** The row open in the preview: the current wash. */
export const stateCurrent: Story = { args: { current: true } };

/** In a tree the toggle only expands and collapses; it does not open the item. */
export const interactionToggleChildren: Story = {
  parameters: { grid: 'treegrid' },
  args: { level: 1, expanded: true, onToggle: fn() },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Collapse ${items[1].title}` }));
    await expect(args.onToggle).toHaveBeenCalledOnce();
    await expect(args.onOpen).not.toHaveBeenCalled();
  }
};

/** The kebab menu offers the item's actions; choosing one runs it and does not open the item. */
export const interactionMenu: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: `Show only items in “${items[1].title}”` }));
    await expect(scope).toHaveBeenCalledWith(items[1].id);
    await expect(args.onOpen).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
