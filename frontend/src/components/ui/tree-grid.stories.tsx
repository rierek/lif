import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from 'lucide-react';
import { expect, fn, within } from 'storybook/test';
import { GridCell, GridRow } from './grid-row';
import { Icon } from './icon';
import { TreeGrid } from './tree-grid';

/** Sample rows: a top row and two below it, with the cells of the header columns. */
const Row = ({ level, title, open }: { level: number; title: string; open?: boolean }) => (
  <GridRow level={level} expanded={open} onToggle={open === undefined ? undefined : fn()} toggleLabel={`Collapse ${title}`} section={level === 0} onOpen={fn()}>
    <GridCell width="glyph">
      <Icon glyph={Box} label="Sample glyph" />
    </GridCell>
    <GridCell width="fill" title={title}>
      {title}
    </GridCell>
    <GridCell width="id">story-{level}</GridCell>
    <GridCell width="status" />
    <GridCell width="bar" />
    <GridCell width="percent" />
    <GridCell width="count" />
    <GridCell width="menu" />
  </GridRow>
);

const meta = {
  title: 'Molecules/TreeGrid',
  component: TreeGrid,
  parameters: { layout: 'padded' },
  args: {
    label: 'Sample tree',
    columns: [
      { label: 'Title', width: 'fill' },
      { label: 'Id', width: 'id' },
      { label: 'Status', width: 'status' },
      { label: 'Progress', width: 'bar' },
      { label: 'Percent done', width: 'percent', hidden: true },
      { label: 'Done', width: 'count' }
    ],
    children: (
      <>
        <Row level={0} title="Story-only release" open />
        <Row level={1} title="Story-only epic" />
        <Row level={1} title="Story-only feature" />
      </>
    )
  }
} satisfies Meta<typeof TreeGrid>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A header row, then the rows; the id column lines up under its header. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Sample tree' });
    const header = within(grid).getByRole('columnheader', { name: 'Id' }).getBoundingClientRect();
    const cell = within(grid).getAllByRole('gridcell').find((c) => c.textContent === 'story-0')!.getBoundingClientRect();
    await expect(Math.round(cell.left)).toBe(Math.round(header.left));
  }
};

/** A header with a menu is the button of its column, with ⌄; a sorted one shows the arrow and says so. */
export const varHeadMenus: Story = {
  args: {
    columns: [
      { label: 'Title', width: 'fill', menu: { id: 'title', name: 'Title, column menu, sorted ascending', sorted: { desc: false, rank: null }, entries: () => ({}) } },
      { label: 'Id', width: 'id', menu: { id: 'id', name: 'Id, column menu', entries: () => ({}) } },
      { label: 'Status', width: 'status' },
      { label: 'Progress', width: 'bar' },
      { label: 'Percent done', width: 'percent', hidden: true },
      { label: 'Done', width: 'count' }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Id, column menu' }).querySelector('svg')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Title, column menu, sorted ascending' }).closest('[role="columnheader"]')).toHaveAttribute('aria-sort', 'ascending');
  }
};

/** A narrow grid: the id, the status name and the progress give way to the title (a container query, not the window); a sorted column that is gone is named beside the title head. */
export const varNarrow: Story = {
  args: {
    columns: [
      { label: 'Title', width: 'fill', menu: { id: 'title', name: 'Title, column menu, sorted ascending, key 2', sorted: { desc: false, rank: 2 }, entries: () => ({}) } },
      { label: 'Id', width: 'id', menu: { id: 'id', name: 'Id, column menu, sorted ascending, key 1', sorted: { desc: false, rank: 1 }, entries: () => ({}) } },
      { label: 'Status', width: 'status' },
      { label: 'Progress', width: 'bar' },
      { label: 'Percent done', width: 'percent', hidden: true },
      { label: 'Done', width: 'count' }
    ]
  },
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-column-head="id"]')).not.toBeVisible();
    await expect(within(canvasElement).getByRole('columnheader', { name: /Id ?, sorted ascending, key 1/ })).toBeVisible();
  }
};
