import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { FoundNothing } from '@/components/find/found-nothing';
import { buildBoard } from '@/lib/board';
import type { Row } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { boardRows } from '@/testing/board';
import { ItemBoard, type ItemBoardProps } from './item-board';

const titles = new Map(boardRows.map((row) => [row.id, row.title]));

/** The organism with the board of the sample rows. */
function Stateful(props: ItemBoardProps) {
  const workflow = useWorkflow();
  const board = useMemo(
    () => buildBoard(new Map(boardRows.map((row) => [row.id, row])), boardRows, workflow, { containers: false, hiddenColumns: [], group: null, lanes: [], filtering: false }),
    [workflow]
  );
  return <ItemBoard {...props} containerTypes={workflow.types.filter((type) => type.emphasis).map((type) => type.name)} columns={board.columns} lanes={board.lanes} />;
}

const meta = {
  title: 'Organisms/ItemBoard',
  component: ItemBoard,
  // FoundNothing reads the open saved view from the address.
  parameters: { layout: 'padded', router: { url: '/items?view=board' } },
  args: {
    phone: false,
    loading: false,
    items: boardRows.length,
    total: 40,
    found: 40,
    hidden: 0,
    onShowHidden: fn(),
    containerTypes: [],
    nothing: <FoundNothing state={{ ...EMPTY_STATE, search: 'lantern' }} total={40} onChange={fn()} />,
    onNewItem: fn(),
    onShowContainers: fn(),
    columns: [],
    lanes: [],
    parentOf: (row: Row) => titles.get(row.parentId ?? ''),
    menu: () => [],
    openId: null,
    onOpen: fn(),
    onShowAll: fn(), onMoveColumn: fn(), onHideColumn: fn(),
    expanded: new Set<string>(),
    locked: false,
    onEscape: fn(() => false),
    movable: true,
    onMove: fn(),
    onSetStatus: fn()
  },
  render: (args) => <Stateful {...args} />
} satisfies Meta<typeof ItemBoard>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The grid of cards under the toolbar of the page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('region', { name: 'Board' })).toBeInTheDocument();
  }
};

/** Below 48rem: one status at a time. */
export const varPhone: Story = {
  args: { phone: true },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'Status' })).toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: 'Board' })).toBeNull();
  }
};

/** Before the workflow and the store are there. */
export const stateBoardLoading: Story = {
  args: { loading: true },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading the board');
  }
};

/** A store without any item: the way to the first one, as in the List. */
export const stateStoreEmpty: Story = {
  args: { items: 0, total: 0, found: 0 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No items yet')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'New item' }));
    await expect(args.onNewItem).toHaveBeenCalled();
  }
};

/** Only milestones and epics: they are lanes, not cards. The type names come from the workflow. */
export const stateContainersOnly: Story = {
  args: { total: 0, found: 0 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The board shows work items. Milestones and epics are lanes.')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Show containers' }));
    await expect(args.onShowContainers).toHaveBeenCalled();
  }
};

/** Cards there are, but each stands in a hidden column or lane. */
export const stateCardsHidden: Story = {
  args: { found: 3, hidden: 3 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('3 cards are in hidden columns or lanes.')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Show all' }));
    await expect(args.onShowHidden).toHaveBeenCalled();
  }
};

/** The search or filters leave no card: what the List says, in place of the grid. */
export const stateNothingFound: Story = {
  args: { found: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No items found')).toBeInTheDocument();
  }
};

/** A move that did not go through, above the board: a changed card can be moved again. */
export const stateMoveRefused: Story = {
  args: { banner: { message: '“Alpha”: Nothing was changed. The item changed on disk.', again: fn(), dismiss: fn() } },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Apply again' }));
    await expect(args.banner!.again).toHaveBeenCalled();
  }
};
