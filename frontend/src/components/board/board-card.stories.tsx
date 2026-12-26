import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { itemActions } from '@/lib/interactions';
import { startLiveStore } from '@/lib/live';
import { boardRows } from '@/testing/board';
import { reset } from '@/testing/fake-client';
import { BoardCard } from './board-card';

const rowOf = (id: string) => boardRows.find((row) => row.id === id)!;
const card = rowOf('bd-t14');
/** The title button: its name starts with the title, the menu's with "Actions for". */
const TITLE = new RegExp(`^${card.title}, `);

const meta = {
  title: 'Molecules/BoardCard',
  component: BoardCard,
  parameters: { layout: 'padded' },
  args: { row: card, open: false, tabbable: true, actions: itemActions(card.id, { open: fn(), edit: fn(), remove: fn() }), onOpen: fn(), index: 0, of: 1 },
  // A card is a list item of a column; the blocked state comes from the fake server.
  render: (args) => (
    <ul aria-label="todo, 1 card" className="w-60 bg-group p-1.5">
      <BoardCard {...args} />
    </ul>
  ),
  beforeEach: () => {
    reset(boardRows);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof BoardCard>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The glyph of the type, the title, the menu, then the ID. The name adds the status the column says to the eye. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: `${card.title}, todo, task bd-t14` })).toBeInTheDocument();
  }
};

/** A title longer than two lines ends with an ellipsis; the whole of it is the tooltip and the name. */
export const varLongTitle: Story = {
  args: { row: rowOf('bd-t36') }
};

/** A parent the lane does not name stands dim behind the ID, cut to the room. */
export const varParent: Story = {
  args: { parent: 'Moves without a mouse' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /in “Moves without a mouse”$/ })).toBeInTheDocument();
  }
};

/** A priority that is not the default shows its symbol, a blocked item the blocked mark; both are in the name. */
export const varPriorityBlocked: Story = {
  args: { row: rowOf('bd-b03') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('img', { name: /^Blocked/ })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: /high priority, blocked$/ })).toBeInTheDocument();
  }
};

/** A long ID is cut, with its tooltip, so the parent keeps some room and the marks stay inside the card. */
export const varLongId: Story = {
  args: { row: { ...rowOf('bd-b03'), id: 'customer-portal-6ahbq2x' }, parent: 'Moves without a mouse' },
  beforeEach: () => reset([...boardRows, { ...rowOf('bd-b03'), id: 'customer-portal-6ahbq2x' }]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const item = canvas.getByRole('listitem').getBoundingClientRect();
    const blocked = await canvas.findByRole('img', { name: /^Blocked/ });
    await expect(blocked.getBoundingClientRect().right).toBeLessThanOrEqual(item.right);
    await expect(canvas.getByTitle('Moves without a mouse').getBoundingClientRect().width).toBeGreaterThanOrEqual(48);
  }
};

/** The item open in the drawer: the inset ground and a ring, not colour alone. */
export const stateCardOpen: Story = {
  args: { open: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: TITLE })).toHaveAttribute('aria-current', 'true');
  }
};

/** The place of a lifted card: a dashed frame and dim text, while the card is in the hand. */
export const stateLifted: Story = {
  args: { lifted: true, drag: {} },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('listitem')).toHaveAttribute('data-lifted');
  }
};

/** A press anywhere on the card opens the item; the menu lies above and takes its own press. Title and menu are the two stops. */
export const interactionOpen: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole('button', { name: TITLE });
    const menu = canvas.getByRole('button', { name: `Actions for ${card.title}` });
    await userEvent.tab();
    await expect(title).toHaveFocus();
    await userEvent.tab();
    await expect(menu).toHaveFocus();
    await userEvent.click(title);
    await expect(args.onOpen).toHaveBeenCalledWith(card.id);
    await expect(args.onOpen).toHaveBeenCalledTimes(1);
  }
};
