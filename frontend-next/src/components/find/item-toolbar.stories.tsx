import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleHelp, Settings } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { DataTableColumnsMenu } from '@/components/data-table/data-table';
import { EMPTY_STATE, toTableView, type DataViewState } from '@/components/data-view/data-view';
import { itemTableColumns } from '@/components/items-table/columns';
import { Button } from '@/components/ui/button';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { findColumns } from './find-columns';
import { ItemToolbar, type ItemToolbarProps } from './item-toolbar';
import { ViewSwitcher, type ItemView } from './view-switcher';

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);

/** The end of the bar on the items page: the Columns menu of the table. */
const ColumnsMenu = <DataTableColumnsMenu columns={itemTableColumns(wf)} view={toTableView(EMPTY_STATE)} onView={() => {}} />;

/** The end of the bar: the view switch, then settings and help, as icon `Button`s. */
function Tools() {
  const [view, setView] = useState<ItemView>('list');
  return (
    <>
      <ViewSwitcher value={view} onValueChange={setView} />
      <Button icon={Settings} label="Settings" />
      <Button icon={CircleHelp} label="Help" />
    </>
  );
}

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
    after: ColumnsMenu
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The bar as the items page shows it: the search box, filter and sort, the Blocked and Blocking switches, the count and the Columns menu. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('searchbox', { name: 'Search items' })).toBeVisible();
    for (const name of ['Blocked', 'Blocking', 'Columns']) await expect(canvas.getByRole('button', { name })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${items.length} items`);
  }
};

/** The icon bar at the top right: search opens into a field, then filter, sort, the Blocked and Blocking switches as icons, view switch, settings and help. */
export const varCompact: Story = {
  args: { after: <Tools />, compact: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ['Search items', 'Filter', 'Sort', 'Blocked', 'Blocking', 'List', 'Tree', 'Settings', 'Help']) {
      await expect(canvas.getByRole('button', { name })).toBeVisible();
    }
    // The switches show no text: the icon carries the look, the label the name and the tooltip.
    for (const name of ['Blocked', 'Blocking']) {
      const button = canvas.getByRole('button', { name });
      await expect(button).toHaveTextContent(/^$/);
      await expect(button).toHaveAttribute('title', name);
    }
    await expect(canvas.getByRole('group', { name: 'Blocked or blocking' })).toBeVisible();
    expect(canvas.queryByRole('searchbox')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Search items' }));
    await expect(await canvas.findByRole('searchbox', { name: 'Search items' })).toHaveFocus();
  }
};

const FILTERED = { ...EMPTY_STATE, facets: { status: { include: [wf.statuses[1].name], exclude: [] } }, blocked: true, scope: 'demo-e002' };

/** A filter, a scope and a switch are set: the chips stand below the bar, the Blocked switch is pressed. */
export const stateFiltered: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent('Status:');
    await expect(canvas.getByTestId('scope')).toHaveTextContent('Items page');
    await expect(canvas.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'true');
  }
};

/** In the icon bar one Clear all resets the filter, the scope and the switch; a pressed icon switch shows its ring. */
export const interactionClearAll: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page', after: <Tools />, compact: true },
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
