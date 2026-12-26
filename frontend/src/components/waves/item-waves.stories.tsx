import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { boardOf, CARD_NAME_A11Y, fair, FAIR } from '@/testing/waves';
import { ItemWaves } from './item-waves';

const rows = [...items, ...fair];
const root = fair[0]!;
const board = boardOf(rows, FAIR);
const loop = boardOf(
  rows.map((row) => (row.id === 'demo-w01' ? { ...row, blockedByIds: ['demo-w05'] } : row)),
  FAIR
);

const meta = {
  title: 'Organisms/ItemWaves',
  component: ItemWaves,
  parameters: { layout: 'padded', a11y: CARD_NAME_A11Y },
  args: {
    root: FAIR,
    data: { root, board },
    phone: false,
    matched: null,
    nothing: 'No item matches.',
    openId: null,
    from: null,
    critical: true,
    redundant: false,
    onRefresh: fn(),
    onTogglePath: fn(),
    onRoot: fn(),
    onOpen: fn(),
    onEscape: fn(() => false),
    onNewChild: fn()
  },
  // The trail, the root menu and the picker read the live store of the fake server.
  beforeEach: () => {
    reset(rows);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof ItemWaves>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The waves of an item: the line with its title and the count, and the board. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByTitle('4 waves · 1 redundant')).toBeVisible();
    await expect(canvas.getByText(/Critical path$/)).toBeVisible();
    await expect(await canvas.findByText('Send the invitations')).toBeInTheDocument();
  }
};

/** No scope: a picker of the items with children. */
export const stateChoose: Story = {
  args: { root: null, data: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Choose an item' })).toBeVisible();
    await expect(canvas.getByRole('combobox')).toBeInTheDocument();
  }
};

/** The server does not know the root. */
export const stateUnknown: Story = {
  args: { root: 'demo-nothing', data: undefined, problem: 'unknown' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'This item does not exist.' })).toBeVisible();
    await expect(canvas.getByText('demo-nothing')).toBeVisible();
  }
};

/** A read that takes longer than a second says so; no empty cards stand in for the board. */
export const stateLoading: Story = {
  args: { data: undefined },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading waves');
  }
};

/** No answer, and nothing shown yet. */
export const stateFailed: Story = {
  args: { data: undefined, problem: 'unreachable' },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The waves could not be loaded.');
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRefresh).toHaveBeenCalled();
  }
};

/** A later read failed: the last board stays. */
export const stateStale: Story = {
  args: { problem: 'unreachable' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The waves may be out of date.');
    await expect(await canvas.findByText('Send the invitations')).toBeInTheDocument();
  }
};

/** The files hold a loop: the board is drawn and a warning names its items and the way out. */
export const stateLoop: Story = {
  args: { data: { root, board: loop } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      '“Sign up the food stalls”, “Draw the floor plan with every stall, the stage and the two exits”, “Send the invitations” and 1 more block each other in a loop. Remove one of these links.'
    );
  }
};

/** An item without children, or with scrapped ones only. */
export const stateNoChildren: Story = {
  args: { data: { root, board: { nodes: [], edges: [] } } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('“Spring fair” has no children, or all are scrapped.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'New child' }));
    await expect(args.onNewChild).toHaveBeenCalledWith(FAIR);
  }
};

/** Children without any link between them: the waves as the server sends them. */
export const stateNoDependencies: Story = {
  args: { data: { root, board: { nodes: board.nodes.map((node) => ({ ...node, critical: false })), edges: [] } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No dependencies yet')).toBeVisible();
  }
};

const focusCard = async (canvasElement: HTMLElement, id: string) => {
  await waitFor(() => expect(canvasElement.querySelector(`[data-wave-card="${id}"]`)).not.toBeNull());
  canvasElement.querySelector<HTMLElement>(`[data-wave-card="${id}"]`)!.focus();
};
/** `b` on card `from`, `b` on card `to`. */
const draw = async (canvasElement: HTMLElement, from: string, to: string) => {
  await focusCard(canvasElement, from);
  await userEvent.keyboard('b');
  await focusCard(canvasElement, to);
  await userEvent.keyboard('b');
};

/** A link that stands already is refused by name, and its arrow is selected. */
export const stateDuplicate: Story = {
  play: async ({ canvasElement, canvas }) => {
    await draw(canvasElement, 'demo-w02', 'demo-w04');
    await expect(await canvas.findByTestId('waves-refusal')).toHaveTextContent(
      'Dependency not drawn. Nothing was changed.“Sign up the food stalls” already blocks “Draw the floor plan with every stall, the stage and the two exits”.'
    );
    await expect(await canvas.findByRole('button', { name: 'Remove' })).toBeVisible();
  }
};

/** A link that would close a loop is refused with the items of the loop. */
export const stateRefusedLoop: Story = {
  play: async ({ canvasElement, canvas }) => {
    await draw(canvasElement, 'demo-w05', 'demo-w02');
    await expect(await canvas.findByTestId('waves-refusal')).toHaveTextContent(
      '“Send the invitations” already waits for “Sign up the food stalls” (“Sign up the food stalls”, “Send the invitations”, “Draw the floor plan with every stall, the stage and the two exits”). Remove one of these links first.'
    );
  }
};

/** `b` on a card starts to draw: the line says what it takes; Escape ends it. */
export const interactionDraw: Story = {
  play: async ({ canvasElement, canvas, args }) => {
    await focusCard(canvasElement, 'demo-w05');
    await userEvent.keyboard('b');
    await expect(canvas.getByTestId('dependency-bar')).toHaveTextContent('“Send the invitations” blocks … Choose the item that waits.');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByTestId('dependency-bar')).toBeNull();
    await expect(args.onEscape).not.toHaveBeenCalled();
    await draw(canvasElement, 'demo-w05', 'demo-w06');
    // The message stands in the page's message region, outside the story's canvas where there is one.
    await expect(await within(document.body).findByText('“Fix the broken sign at the gate” waits for “Send the invitations”.')).toBeVisible();
    await userEvent.click(within(document.body).getByRole('button', { name: 'Undo' }));
    await expect(await within(document.body).findByText('“Fix the broken sign at the gate” no longer waits for “Send the invitations”.')).toBeVisible();
  }
};

/** A click on the root offers its siblings that have children. */
export const interactionRootMenu: Story = {
  args: { root: 'demo-f004', data: { root: items.find((row) => row.id === 'demo-f004')!, board: boardOf(rows, 'demo-f004') } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Waves of: Item drawer' }));
    await userEvent.click(await within(document.body).findByRole('menuitemradio', { name: 'Search and facets' }));
    await expect(args.onRoot).toHaveBeenCalledWith('demo-f005');
    await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Items page' }));
    await expect(args.onRoot).toHaveBeenCalledWith('demo-e002');
  }
};
