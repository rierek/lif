import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { EMPTY_STATE, toTableView, type DataViewState } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { HelpDialog } from '@/components/shell/help-dialog';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { findColumns } from './find-columns';
import { ItemToolbar, type ItemToolbarProps } from './item-toolbar';
import { ViewSettingsMenu } from './view-settings-menu';
import type { ItemsView } from '@/lib/view-url';
import { ViewSwitcher } from './view-switcher';

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);

/** The cog of a table page: the columns of the table (Items). */
const TableSettings = <ViewSettingsMenu columns={{ columns: itemTableColumns(wf, NO_BLOCKED), view: toTableView(EMPTY_STATE), onView: () => {} }} />;

/** The page owns the open state of the help, as the pages do. */
function Help() {
  const [open, setOpen] = useState(false);
  return <HelpDialog open={open} onOpenChange={setOpen} />;
}

/** The view switch of the roadmap. */
function Views() {
  const [view, setView] = useState<ItemsView>('roadmap');
  return <ViewSwitcher value={view} onValueChange={setView} />;
}

/** The names of the controls of the bar, in the order they stand. */
const controls = (bar: HTMLElement) =>
  [...bar.querySelectorAll('button')].map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '').filter((name) => name !== 'Clear all');

/** The page keeps the state; the story keeps it here. */
function Stateful({ start, ...props }: Omit<ItemToolbarProps, 'state' | 'onChange'> & { start: DataViewState }) {
  const [state, setState] = useState(start);
  return <ItemToolbar {...props} state={state} onChange={setState} />;
}

const meta = {
  title: 'Organisms/ItemToolbar',
  component: Stateful,
  parameters: { layout: 'padded' },
  args: {
    start: EMPTY_STATE,
    columns,
    rows: items,
    total: items.length,
    scopeLabel: undefined,
    error: undefined,
    settings: TableSettings,
    help: <Help />
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The bar as the Items page shows it: Search, Filter, Sort, the Blocked and Blocking pair, the view settings cog and Help. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(controls(canvasElement)).toEqual(['Search items', 'Filter', 'Sort', 'Blocked', 'Blocking', 'View settings', 'Help']);
    // The switches show no text: the icon carries the look, the label the name and the tooltip.
    for (const name of ['Blocked', 'Blocking']) {
      const button = canvas.getByRole('button', { name });
      await expect(button).toHaveTextContent(/^$/);
      await expect(button).toHaveAttribute('title', name);
    }
    await expect(canvas.getByRole('group', { name: 'Blocked or blocking' })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${items.length} items`);
    expect(canvas.queryByRole('button', { name: 'Columns' })).toBeNull();
    expect(canvas.queryByRole('searchbox')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Search items' }));
    await expect(await canvas.findByRole('searchbox', { name: 'Search items' })).toHaveFocus();
  }
};

/** The bar as the Roadmap page shows it: the same controls, the view switch added before the cog. */
export const varRoadmap: Story = {
  args: { views: <Views />, settings: <ViewSettingsMenu options={[{ label: 'Hide done', checked: false, onChange: () => {} }]} /> },
  play: async ({ canvasElement }) => {
    await expect(controls(canvasElement)).toEqual(['Search items', 'Filter', 'Sort', 'Blocked', 'Blocking', 'List', 'Roadmap', 'View settings', 'Help']);
  }
};

const FILTERED = { ...EMPTY_STATE, facets: { status: { include: [wf.statuses[1].name], exclude: [] } }, blocked: true, scope: 'demo-e002' };

/** A filter, a scope and a switch are set: the chips stand below the bar, the Blocked switch is pressed. */
export const stateFiltered: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // One chip per field: how many of its values show (an old include link reads as only those).
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent(`Status:1 of ${wf.statuses.length}`);
    await expect(canvas.getByTestId('scope')).toHaveTextContent('Items page');
    await expect(canvas.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'true');
  }
};

/** One reset clears the filter, the scope and the switch; its name says the scope is included. A pressed icon switch shows its ring. */
export const interactionClearAll: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(canvas.getByTestId('filter-blocked')).boxShadow).not.toBe('none');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toBeNull();
    await expect(canvas.queryByTestId('scope')).toBeNull();
    await expect(canvas.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.queryByRole('button', { name: 'Clear all' })).toBeNull();
  }
};

/** The filter lists a field's values as checkboxes: unchecking one hides it, All is indeterminate, None and All check or uncheck every value, and one chip reads "Status: N of M". */
export const interactionCheckValues: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const count = wf.statuses.length;
    await userEvent.click(canvas.getByRole('button', { name: 'Filter' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Status/ }, { timeout: 10000 }));
    const all = await screen.findByRole('checkbox', { name: 'All' });
    await expect(all).toHaveAttribute('aria-checked', 'true');
    await expect(screen.getAllByRole('checkbox')).toHaveLength(count + 1);
    await userEvent.click(screen.getByRole('checkbox', { name: wf.statuses[0].name }));
    await expect(screen.getByRole('checkbox', { name: wf.statuses[0].name })).toHaveAttribute('aria-checked', 'false');
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent(`Status:${count - 1} of ${count}`));
    await userEvent.click(all);
    await expect(all).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="chip"]')).toBeNull());
    await userEvent.click(all);
    await expect(all).toHaveAttribute('aria-checked', 'false');
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent(`Status:0 of ${count}`));
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[data-slot="chip"] button')!);
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="chip"]')).toBeNull());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};
