import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { EmptyState } from '@/components/ui/empty-state';
import { client, connection } from '@/lib/client';
import { itemActions, selectionActions } from '@/lib/interactions';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { findColumns } from '@/components/find/find-columns';
import { ItemTable, type ItemTableProps } from './item-table';

const wf = buildWorkflow(workflow);
/** The values the head filters offer, as the page hands them over: the rows of the toolbar and its fields. */
const filter = { rows: items, columns: findColumns(wf, ['web', 'design']) };

/** The page keeps the view state and the order of the columns; the story keeps them here. */
function Stateful(props: Omit<ItemTableProps, 'state' | 'onStateChange' | 'heads'>) {
  const [state, setState] = useState(EMPTY_STATE);
  const [order, setOrder] = useState<readonly string[]>([]);
  return <ItemTable {...props} state={state} onStateChange={setState} heads={{ filter, order, onOrder: setOrder }} />;
}

// The sample status the fold stories use: the first one that holds items.
const sampleStatus = items[0]!.status;
// The heading of the sample status, once the rows have loaded.
const headOf = async (canvasElement: HTMLElement) => {
  const heads = await within(canvasElement).findAllByTestId('section', {}, { timeout: 10000 });
  return heads.find((head) => head.dataset.status === sampleStatus)!;
};
const inStatus = (status: string) => items.filter((row) => row.status === status).length;
const parents = new Set(items.flatMap((row) => (row.parentId ? [row.parentId] : [])));
const verbs = { edit: fn(), scope: fn(), complete: fn(), scrap: fn(), remove: fn() };

const meta = {
  title: 'Organisms/ItemTable',
  component: Stateful,
  parameters: { layout: 'padded' },
  args: {
    rows: items,
    loading: false,
    filtered: false,
    actions: (row) => itemActions(row.id, { ...verbs, scope: parents.has(row.id) ? verbs.scope : undefined }),
    empty: <EmptyState message="No item matches the filters." />,
    selected: null,
    onOpen: fn()
  },
  // A live connection (else the table recedes as stale) and the blocked marks of the fake server. `parameters.stale` leaves
  // the live store out and ends the feed a story before may have left live.
  beforeEach: ({ parameters }) => {
    reset(items);
    if (parameters.stale) connection.lost();
    const stops = [...(parameters.stale ? [] : [startLiveStore()]), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Every item, in sections by configured status with their counts; a click on a row opens the item. A section heading stands on the group tone. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const section = await headOf(canvasElement);
    // The row paints the `group` step of the surface ladder, which an item row (the page tone) does not.
    const probe = Object.assign(document.createElement('div'), { className: 'bg-group' });
    canvasElement.append(probe);
    await expect(getComputedStyle(section.closest('tr')!).backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
    probe.remove();
    await userEvent.click(within(canvasElement).getAllByTestId('title')[0]);
    await expect(args.onOpen).toHaveBeenCalled();
  }
};

/** A search, filter or scope narrows the rows: one flat list, no sections. */
export const varNarrowed: Story = {
  args: { filtered: true, rows: items.slice(0, 5) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-testid="section"]')).toBeNull();
  }
};

/** A narrow list hides the Blocked column: the status cell carries the glyph, so a phone keeps the mark. */
export const varBlockedColumnHidden: Story = {
  render: (args) => <ItemTable {...args} state={{ ...EMPTY_STATE, hidden: ['tags', 'blocked'] }} onStateChange={fn()} heads={{ filter, order: [], onOrder: fn() }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('columnheader', { name: /Blocked/ })).toBeNull();
    await expect((await canvas.findAllByRole('img', { name: /^Blocked/ })).length).toBeGreaterThan(0);
  }
};

/** An ID longer than its 130 px column: the prefix ends in an ellipsis, the end of the ID stays, the full ID is the tooltip, and it does not reach the next cell (beans-rc65). */
export const varLongId: Story = {
  args: { rows: items.map((row, index) => (index === 1 ? { ...row, id: 'sproutling-feature-0042-a-very-long-identifier' } : row)) },
  play: async ({ canvasElement }) => {
    const id = await within(canvasElement).findByTitle('sproutling-feature-0042-a-very-long-identifier');
    const cell = id.closest('td')!;
    const prefix = id.querySelector<HTMLElement>('[aria-hidden] > span')!;
    await expect(prefix.scrollWidth).toBeGreaterThan(prefix.clientWidth);
    await expect(cell.getBoundingClientRect().width).toBeLessThanOrEqual(130);
    await expect(id.getBoundingClientRect().right).toBeLessThanOrEqual(cell.getBoundingClientRect().right);
    await expect(cell.getBoundingClientRect().right).toBeLessThanOrEqual(cell.nextElementSibling!.getBoundingClientRect().left + 1);
  }
};

/** The column titles as they stand, without the box and the actions. */
const titles = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll('[data-column-head]')].map((head) => head.getAttribute('data-column-head'));
/** Opens the menu of a column head and picks an entry. */
const pick = async (canvasElement: HTMLElement, column: RegExp, entry: string) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: column }));
  await userEvent.click(await screen.findByRole('menuitem', { name: entry }, { timeout: 10000 }));
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};

/** "Move left" in the head of Title: the column changes its place, the focus stays on its head and the place is said. */
export const varMovedTitle: Story = {
  play: async ({ canvasElement }) => {
    await headOf(canvasElement);
    await pick(canvasElement, /^Title, column menu/, 'Move left');
    await expect(titles(canvasElement).slice(0, 2)).toEqual(['title', 'type']);
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: /^Title, column menu/ })).toHaveFocus());
    await expect(within(canvasElement).getByText(/^Title is now column 1 of \d+\.$/)).toBeInTheDocument();
  }
};

/** Title hidden by an address or a view saved before it always showed: the group heads still name their status, across the row. */
export const varHiddenTitle: Story = {
  render: (args) => <ItemTable {...args} state={{ ...EMPTY_STATE, hidden: ['tags', 'title'] }} onStateChange={fn()} heads={{ filter, order: [], onOrder: fn() }} />,
  play: async ({ canvasElement }) => {
    await headOf(canvasElement);
    await expect(titles(canvasElement)).not.toContain('title');
    await expect((await headOf(canvasElement)).closest('td')).toHaveAttribute('colspan', String(titles(canvasElement).length + 1));
  }
};

const bulk = { step: fn(), copy: fn() };

function CheckingTwo(args: Parameters<typeof Stateful>[0]) {
  const two = items.slice(0, 2).map((row) => row.id);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set(two));
  const checkedInMenu = (row: (typeof items)[number]) => (checked.has(row.id) ? checked.size : undefined);
  return <Stateful {...args} rows={items.slice(0, 4)} filtered checked={checked} onCheckedChange={setChecked} checkedInMenu={checkedInMenu} actions={(row) => (checkedInMenu(row) ? selectionActions(two, bulk) : args.actions(row))} />;
}

/** The menu of one of several checked rows is theirs: it says how many and does to all of them what the palette can. */
export const varSelection: Story = {
  render: CheckingTwo,
  play: async ({ canvasElement }) => {
    const rows = await within(canvasElement).findAllByTestId('title', {}, { timeout: 10000 });
    await userEvent.click(within(rows[0]!.closest('tr')!).getByRole('button', { name: /Row actions/ }));
    const menu = await screen.findByRole('menu', { name: '2 selected items' }, { timeout: 10000 });
    await expect(within(menu).getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual(['Set status…s', 'Set type…t', 'Set priority…p', 'Move to parent…a', 'Edit tags…g', 'Copy 2 selected']);
  }
};

/** A group head with boxes: it keeps its box, which stands for its items, and starts behind the box column. */
export const stateGroupChecked: Story = {
  args: { checked: new Set(items.filter((row) => row.status === sampleStatus).map((row) => row.id)), onCheckedChange: fn() },
  play: async ({ canvasElement }) => {
    const head = await headOf(canvasElement);
    const row = head.closest('tr')!;
    await expect(within(row).getByRole('checkbox', { name: `Select all ${sampleStatus}` })).toBeChecked();
    const [box, label] = [...row.querySelectorAll('td')];
    await expect(label!.getBoundingClientRect().left).toBeCloseTo(box!.getBoundingClientRect().right, 0);
  }
};

/** Nothing found: the table shows what the page passes as `empty`. */
export const stateEmpty: Story = {
  args: { filtered: true, rows: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No item matches the filters.')).toBeVisible();
  }
};

/** The store holds no row yet. */
export const stateLoading: Story = {
  args: { loading: true, rows: [] }
};

/** The open item: its row is marked selected. */
export const stateRowSelected: Story = {
  args: { selected: items[3].id },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(`[data-id="${items[3].id}"]`)?.closest('tr')).toHaveAttribute('aria-current', 'true');
  }
};

// The relative luminance of a CSS colour as the browser paints it (WCAG 2): a canvas turns any colour into pixels.
function luminance(colour: string): number {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** The page keeps the checked set; the story keeps it here. */
function Checking(args: Parameters<typeof Stateful>[0]) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set([items.find((row) => row.status === sampleStatus)!.id]));
  return <Stateful {...args} checked={checked} onCheckedChange={setChecked} />;
}

/** Checked rows: the heading of a section with a part checked and the box in the head are mixed; Space on the heading checks the section. */
export const stateChecked: Story = {
  render: Checking,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const head = await headOf(canvasElement);
    const group = canvas.getByRole<HTMLInputElement>('checkbox', { name: `Select all ${sampleStatus}` });
    await expect(group.indeterminate).toBe(true);
    await expect(canvas.getByRole<HTMLInputElement>('checkbox', { name: 'Select all rows' }).indeterminate).toBe(true);
    await expect(canvas.getByRole('grid')).toHaveAttribute('aria-multiselectable', 'true');
    head.closest('tr')!.focus();
    await userEvent.keyboard(' ');
    await expect(group).toBeChecked();
    await expect(head.closest('tr')).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getAllByRole('row').filter((row) => row.getAttribute('aria-selected') === 'true').length).toBeGreaterThan(1);
  }
};

/** No live connection: the list may be out of date and recedes by colour, not by opacity, and keeps AA (the axe check runs). */
export const stateStale: Story = {
  parameters: { stale: true },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector<HTMLElement>('[data-stale]')!;
    await expect(getComputedStyle(frame).opacity).toBe('1');
    const title = within(canvasElement).getAllByTestId('title')[0]!;
    const text = getComputedStyle(title).color;
    await expect(text).toBe(getComputedStyle(frame).color);
    // Axe does not see hover: the row text keeps AA on the hover surface (`inset`) too.
    const inset = getComputedStyle(document.documentElement).getPropertyValue('--inset').trim();
    await expect(inset).toMatch(/^#/);
    await expect(contrast(text, inset)).toBeGreaterThanOrEqual(4.5);
  }
};

/** A status section is a button with `aria-expanded`: it folds the items away and keeps its count; `l`, `h` and Enter on the row fold and unfold it. */
export const interactionSectionFold: Story = {
  play: async ({ canvasElement }) => {
    const section = await headOf(canvasElement);
    const button = within(section).getByRole('button');
    const first = items.find((row) => row.status === sampleStatus)!;
    const shown = () => canvasElement.querySelector(`[data-id="${first.id}"]`) !== null;
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(shown()).toBe(true));
    // The focus sits on the row: its own name says the count and the fold state.
    const count = inStatus(sampleStatus);
    const name = (state: string) => `${sampleStatus}, ${count} ${count === 1 ? 'item' : 'items'}, ${state}`;
    await expect(section.closest('tr')).toHaveAccessibleName(name('expanded'));
    await userEvent.click(button);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(section.closest('tr')).toHaveAccessibleName(name('collapsed'));
    await expect(section).toHaveAttribute('data-count', String(inStatus(sampleStatus)));
    await waitFor(() => expect(shown()).toBe(false));
    // The row takes the keys: l unfolds, j folds again (as the arrows), Enter toggles.
    section.closest('tr')!.focus();
    await userEvent.keyboard('l');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(shown()).toBe(true));
    await userEvent.keyboard('j');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Enter}');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  }
};

/** The menu of an item row: Edit first, Delete last; Edit asks the page to open the item with its form. */
export const interactionRowMenu: Story = {
  play: async ({ canvasElement }) => {
    await headOf(canvasElement);
    const row = within(canvasElement).getAllByTestId('title')[0]!.closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: /Row actions/ }));
    const entries = await screen.findAllByRole('menuitem', {}, { timeout: 10000 });
    await expect(entries[0]).toHaveTextContent('Edit');
    await expect(entries.at(-1)).toHaveTextContent('Delete');
    await userEvent.click(entries[0]!);
    await expect(verbs.edit).toHaveBeenCalledWith(row.querySelector<HTMLElement>('[data-id]')!.dataset.id);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
