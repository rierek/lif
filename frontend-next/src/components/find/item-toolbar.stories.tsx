import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleHelp, List, ListTree, Settings } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { Button } from '@/components/ui/button';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { findColumns } from './find-columns';
import { ItemToolbar, type ItemToolbarProps } from './item-toolbar';

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);

/** The end of the bar: a view switch, then settings and help, as icon `Button`s. The view switch becomes ViewSwitcher on ToggleGroup. */
function Tools() {
  const [view, setView] = useState<'list' | 'tree'>('list');
  const pressed = (on: boolean) => ({ 'aria-pressed': on, className: on ? 'bg-inset text-text' : undefined });
  return (
    <>
      <div role="group" aria-label="View" className="inline-flex">
        <Button icon={List} label="List" {...pressed(view === 'list')} onClick={() => setView('list')} />
        <Button icon={ListTree} label="Tree" {...pressed(view === 'tree')} onClick={() => setView('tree')} />
      </div>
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
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    start: EMPTY_STATE,
    columns,
    rows: items,
    total: items.length,
    scopeLabel: undefined,
    error: undefined,
    after: <Tools />,
    compact: true
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The icon bar at the top right: search opens into a field, then filter, sort, view switch, settings and help. */
export const Ready: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ['Search items', 'Filter', 'Sort', 'List', 'Tree', 'Settings', 'Help']) {
      await expect(canvas.getByRole('button', { name })).toBeVisible();
    }
    expect(canvas.queryByRole('searchbox')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Search items' }));
    await expect(await canvas.findByRole('searchbox', { name: 'Search items' })).toHaveFocus();
  }
};

/** A filter, a scope and a switch are set: the chips stand below the bar and one Clear all resets them all. */
export const Filtered: Story = {
  args: {
    start: { ...EMPTY_STATE, facets: { status: { include: [wf.statuses[1].name], exclude: [] } }, blocked: true, scope: 'demo-e002' },
    scopeLabel: 'Items page'
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent('Status:');
    await expect(canvas.getByTestId('scope')).toHaveTextContent('Items page');
    await expect(canvas.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toBeNull();
    await expect(canvas.queryByTestId('scope')).toBeNull();
    await expect(canvas.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.queryByRole('button', { name: 'Clear all' })).toBeNull();
  }
};
