import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import type { Row } from '@/lib/live-store';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { findColumns } from '@/components/find/find-columns';
import { buildModel, flatten, type RoadmapRow } from '@/lib/roadmap';
import { setColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { useFold } from '@/lib/use-fold';
import { buildWorkflow } from '@/lib/workflow';
import { storeColouredTypeIcons } from '@/testing/coloured-type-icons';
import { emptyElements, items, workflow as sampleWorkflow } from '@/testing/items';
import { progressById } from '@/testing/progress';
import { ItemRoadmap, type NoteAction } from './item-roadmap';

const workflow = buildWorkflow(sampleWorkflow);

/** The values the head filters offer, as the page hands them over. */
const filter = { rows: items, columns: findColumns(workflow, []) };

/** What the core counts where the tree shows no row: the archived items. */
const archivedCounts: Record<string, number> = { 'demo-x003': 4, 'demo-x004': 1 };

/** Folds rows and keeps the open item and the view, as the roadmap page does. */
function Stateful({ source, progress, counted, onOpenItem, onHideProgress, noteActions }: { source: readonly Row[]; progress: boolean; counted: boolean; onOpenItem: (id: string) => void; onHideProgress: () => void; noteActions?: (row: RoadmapRow) => readonly NoteAction[] }) {
  const [state, setState] = useState(EMPTY_STATE);
  const model = useMemo(() => buildModel(source, workflow), [source]);
  // The feature with tasks under it starts open too, so the stories have leaves to open; the empty elements show their note.
  const folds = useFold(new Set([...model.expanded, 'demo-f004', ...emptyElements.map((row) => row.id)]), false);
  const figures = useMemo(() => {
    const byId = progressById(source);
    for (const [id, total] of Object.entries(archivedCounts)) if (byId.has(id)) byId.set(id, { id, total, completed: total, percent: 100 });
    return byId;
  }, [source]);
  const [selected, setSelected] = useState<string | null>(null);
  const rows = useMemo(() => flatten(model, workflow, { filtering: false, matched: new Set(), hideDone: false, fold: true, sort: state.sort }, folds.expanded), [model, state.sort, folds.expanded]);
  return (
    <ItemRoadmap
      rows={rows}
      progress={progress}
      figures={counted ? figures : null}
      noteActions={noteActions}
      selected={selected}
      locked={false}
      onToggle={(row, open) => folds.setOpen(row.key, open)}
      onOpenItem={(id) => {
        setSelected(id);
        onOpenItem(id);
      }}
      onEscape={() => false}
      state={state}
      onChange={setState}
      filter={filter}
      onHideProgress={onHideProgress}
    />
  );
}

const meta = {
  title: 'Organisms/ItemRoadmap',
  component: ItemRoadmap,
  parameters: { layout: 'padded' },
  args: { rows: [], progress: true, figures: null, selected: null, locked: false, onToggle: fn(), onOpenItem: fn(), onEscape: fn(), state: EMPTY_STATE, onChange: fn(), filter, onHideProgress: fn() },
  // `parameters.source`: the rows of the store; the sample items by default.
  render: function Render(args, { parameters }) {
    return <Stateful source={(parameters.source as Row[] | undefined) ?? items} progress={args.progress} counted={parameters.counted !== false} onOpenItem={args.onOpenItem} onHideProgress={args.onHideProgress} noteActions={args.noteActions} />;
  }
} satisfies Meta<typeof ItemRoadmap>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The sample lines: the active one open with its first active epic; a top row heads each section. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Roadmap' });
    const rows = within(grid).getAllByRole('row').filter((r) => r.hasAttribute('data-key'));
    await expect(rows[0]).toHaveAttribute('aria-level', '1');
    await expect(rows[0]).toHaveAttribute('aria-expanded', 'true');
    await expect(rows[0]).toHaveAttribute('aria-posinset', '1');
    await expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
  }
};

// Four more childless items of the leaf-rank type besides the default one under the open feature: five in all.
const odd = items.find((r) => r.id === 'demo-b008')!;
const manyOdd = [
  ...items,
  ...['The toggle of a row has no hover wash', 'A long title of a row truncates before the id and keeps its tooltip with the whole of it', 'The help lists a key twice', 'A filter chip loses its value on reload'].map((title, i) => ({ ...odd, id: `demo-b10${i}`, title }))
];

/** The heads of the sorting columns and of Progress are the buttons of their menus, with ⌄; Progress only hides. */
export const varHeadMenus: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const names = () => canvas.getAllByRole('button', { name: /, column menu/ }).map((head) => head.getAttribute('data-column-head'));
    await expect(names()).toEqual(['title', 'id', 'status', 'blocked', 'progress']);
    for (const head of canvas.getAllByRole('button', { name: /, column menu/ })) await expect(head.querySelector('svg.lucide-chevron-down')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Title, column menu' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Descending' }, { timeout: 10000 }));
    await userEvent.keyboard('{Escape}');
    await expect(await canvas.findByRole('button', { name: 'Title, column menu, sorted descending' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Progress, column menu' }));
    await expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Hide progress']);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Hide progress' }));
    await expect(args.onHideProgress).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** Progress off in the view button: the tree has no bar, percentage or done-of-all column, in the header or in a row. */
export const varNoProgress: Story = {
  args: { progress: false },
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Roadmap' });
    await expect(within(grid).queryAllByRole('columnheader', { name: /progress|percent|done/i })).toHaveLength(0);
    await expect(within(grid).queryAllByRole('progressbar')).toHaveLength(0);
    await expect(within(grid).getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
  }
};

/** Many childless items of a leaf type other than the default fold into one leaf set per type ("Bugs · 5 (5 open)"); from five on it starts folded. */
export const varLeafSets: Story = {
  parameters: { source: manyOdd },
  play: async ({ canvasElement }) => {
    // A row that stands for no item (a group, a folded run, a set of leaves) has no number of the core: no bar.
    const others = within(canvasElement).getAllByTestId('roadmap-group');
    for (const other of others) await expect(within(other).queryByRole('progressbar')).toBeNull();
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Roadmap' });
    const sets = within(grid).getAllByTestId('roadmap-group').filter((r) => / · 5 \(5 open\)/.test(r.textContent ?? ''));
    await expect(sets).toHaveLength(1);
    await expect(within(grid).queryByTitle(odd.title)).toBeNull();
  }
};

/** Before the server's first answer: the progress columns stand, their cells are empty, so nothing moves when the numbers come. */
export const stateNoNumbersYet: Story = {
  parameters: { counted: false },
  play: async ({ canvasElement }) => {
    const grid = within(within(canvasElement).getByRole('treegrid', { name: 'Roadmap' }));
    await expect(grid.getByRole('columnheader', { name: 'Progress' })).toBeInTheDocument();
    await expect(grid.getByRole('columnheader', { name: 'Done' })).toBeInTheDocument();
    await expect(grid.queryAllByRole('progressbar')).toHaveLength(0);
  }
};

const showThem = fn();
const newChild = fn();
/** The buttons of the page: "Show them" where the archive holds items, "New child" where the element is not finished. */
const noteActions = (off?: string) => (row: RoadmapRow) => [
  ...(row.node.key in archivedCounts ? [{ label: 'Show them', run: showThem }] : []),
  ...(row.node.key === 'demo-x004' ? [] : [{ label: 'New child', run: newChild, disabled: off }])
];

/**
 * Open elements without rows say the true reason, with their ways out: nothing in it, all in the archive, and a finished one that
 * takes no child. Enter on the row presses the first button; Tab reaches both.
 */
export const stateEmptyElements: Story = {
  args: { noteActions: noteActions() },
  parameters: { source: emptyElements },
  play: async ({ canvasElement }) => {
    const notes = within(canvasElement).getAllByTestId('roadmap-note');
    await expect(notes.map((note) => note.textContent)).toEqual(['No items hereNew child', 'All 4 items are in the archive.Show themNew child', '1 item is in the archive.Show them']);
    notes[1]!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(showThem).toHaveBeenCalledOnce();
    await userEvent.tab();
    await expect(document.activeElement).toHaveTextContent('Show them');
    await userEvent.tab();
    await expect(document.activeElement).toHaveTextContent('New child');
    await userEvent.keyboard('{Enter}');
    await expect(newChild).toHaveBeenCalledOnce();
  }
};

/** Offline: "New child" is off with the reason. */
export const stateEmptyElementsOffline: Story = {
  args: { noteActions: noteActions('No connection to the server. Changes are paused.') },
  parameters: { source: emptyElements },
  play: async ({ canvasElement }) => {
    for (const button of within(canvasElement).getAllByRole('button', { name: /New child|No connection/ })) await expect(button).toBeDisabled();
  }
};

/** The twins of the arrows move the cursor and fold: k moves down, i up, j folds the open row, l unfolds it again. */
export const interactionKeys: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid');
    const first = within(grid).getAllByRole('row').find((r) => r.hasAttribute('data-key'))!;
    first.focus();
    await userEvent.keyboard('k');
    await expect(document.activeElement).not.toBe(first);
    await userEvent.keyboard('i');
    await expect(document.activeElement).toBe(first);
    await userEvent.keyboard('j');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('l');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
  }
};

/** The grid is one tab stop: the toggles and other rows are not, so Tab leaves the grid from the cursor row. */
export const interactionTabStop: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid');
    const first = within(grid).getAllByRole('row').find((r) => r.hasAttribute('data-key'))!;
    first.focus();
    await userEvent.tab();
    if (grid.contains(document.activeElement)) await userEvent.tab();
    await expect(grid.contains(document.activeElement)).toBe(false);
  }
};

/** Enter opens every item, a line as well as a leaf; on a group (here a leaf set) it folds. */
export const interactionOpen: Story = {
  parameters: { source: manyOdd },
  play: async ({ args, canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid');
    const rows = within(grid).getAllByRole('row').filter((r) => r.hasAttribute('data-key'));
    const line = rows.find((r) => r.dataset.testid === 'item-row' && r.getAttribute('aria-level') === '1')!;
    const leaf = rows.find((r) => r.dataset.testid === 'item-row' && !r.hasAttribute('aria-expanded'))!;
    const group = rows.find((r) => r.dataset.testid === 'roadmap-group')!;
    for (const row of [line, leaf]) {
      row.focus();
      await userEvent.keyboard('{Enter}');
      await expect(args.onOpenItem).toHaveBeenLastCalledWith(row.dataset.key);
    }
    const open = group.getAttribute('aria-expanded');
    group.focus();
    await userEvent.keyboard('{Enter}');
    await expect(group).not.toHaveAttribute('aria-expanded', open!);
    await expect(args.onOpenItem).toHaveBeenCalledTimes(2);
  }
};

/** "Coloured type icons" off in the app settings: the glyph of a leaf set header and the type glyphs of the rows take the text colour. */
export const interactionTypeIcons: Story = {
  parameters: { source: manyOdd },
  beforeEach: () => storeColouredTypeIcons(true),
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Roadmap' });
    const header = within(grid).getAllByTestId('roadmap-group').find((r) => / · 5 \(5 open\)/.test(r.textContent ?? ''))!;
    // The type glyph of the header: the one svg that is not in the fold button.
    const headerGlyph = [...header.querySelectorAll('svg')].find((g) => !g.closest('button'))!;
    const glyphs = () => [headerGlyph, ...grid.querySelectorAll('[data-testid=type]')];
    // Neutral: the colour of the cell the glyph sits in.
    const neutral = () => glyphs().every((g) => getComputedStyle(g).color === getComputedStyle(g.parentElement!).color);
    await waitFor(() => expect(neutral()).toBe(false));
    setColouredTypeIcons(false);
    await waitFor(() => expect(neutral()).toBe(true));
  }
};
