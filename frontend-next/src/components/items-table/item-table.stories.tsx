import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { EmptyState } from '@/components/ui/empty-state';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemTable, type ItemTableProps } from './item-table';

/** The page keeps the view state; the story keeps it here. */
function Stateful(props: Omit<ItemTableProps, 'state' | 'onStateChange'>) {
  const [state, setState] = useState(EMPTY_STATE);
  return <ItemTable {...props} state={state} onStateChange={setState} />;
}

const meta = {
  title: 'Organisms/ItemTable',
  component: Stateful,
  parameters: { layout: 'padded' },
  args: {
    rows: items,
    loading: false,
    filtered: false,
    scopable: new Set(items.flatMap((row) => (row.parentId ? [row.parentId] : []))),
    onScope: fn(),
    empty: <EmptyState message="No item matches the filters." />,
    selected: null,
    onOpen: fn()
  },
  // A live connection (else the table fades as stale) and the blocked marks of the fake server.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Every item, in sections by configured status with their counts; a click on a row opens the item. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(canvasElement.querySelector('[data-testid="section"]')).not.toBeNull();
    await userEvent.click(within(canvasElement).getAllByTestId('title')[0]);
    await expect(args.onOpen).toHaveBeenCalled();
  }
};

/** A search, filter or scope narrows the rows: one flat list, no sections. */
export const Variant_Narrowed: Story = {
  args: { filtered: true, rows: items.slice(0, 5) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-testid="section"]')).toBeNull();
  }
};

/** Nothing found: the table shows what the page passes as `empty`. */
export const State_Empty: Story = {
  args: { filtered: true, rows: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No item matches the filters.')).toBeVisible();
  }
};

/** The store holds no row yet. */
export const State_Loading: Story = {
  args: { loading: true, rows: [] }
};

/** The open item: its row is marked selected. */
export const State_Selected: Story = {
  args: { selected: items[3].id },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(`[data-id="${items[3].id}"]`)?.closest('tr')).toHaveAttribute('aria-selected', 'true');
  }
};
