import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { HelpDialog } from '@/components/shell/help-dialog';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { findColumns } from './find-columns';
import { ItemToolbar, type ItemToolbarProps } from './item-toolbar';
import type { ItemsView } from '@/lib/view-url';
import { ViewMenu } from './view-menu';

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);

/** The page owns the open state of "Keys and legend", as the pages do. */
function KeysAndLegend() {
  const [open, setOpen] = useState(false);
  return <HelpDialog open={open} onOpenChange={setOpen} />;
}

/** The view button of the items page, on the List or the Roadmap. */
function Views({ start = 'list' }: { start?: ItemsView }) {
  const [view, setView] = useState<ItemsView>(start);
  return <ViewMenu view={{ value: view, onChange: setView }} />;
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
    defaultOrder: 'status, priority, type, title',
    error: undefined,
    views: <Views />,
    help: <KeysAndLegend />
  }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The bar as the Items page shows it: Search, Filter, Sort, Ready, the view button and "Keys and legend"; no gear. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(controls(canvasElement)).toEqual(['Search this list', 'Filter', 'Sort: default order', 'Ready', 'View: List', 'Keys and legend (?)']);
    await expect(canvas.getByRole('button', { name: 'Ready' })).toHaveAttribute('aria-pressed', 'false');
    expect(canvas.queryByRole('button', { name: 'Blocked' })).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${items.length} items`);
    expect(canvas.queryByRole('button', { name: 'Columns' })).toBeNull();
    expect(canvas.queryByRole('searchbox')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Search this list' }));
    await expect(await canvas.findByRole('searchbox', { name: 'Search this list' })).toHaveFocus();
  }
};

/** The bar as the Roadmap page shows it: the same controls, the view button named for the shown view. */
export const varRoadmap: Story = {
  args: { views: <Views start="roadmap" /> },
  play: async ({ canvasElement }) => {
    await expect(controls(canvasElement)).toEqual(['Search this list', 'Filter', 'Sort: default order', 'Ready', 'View: Roadmap', 'Keys and legend (?)']);
  }
};

const FILTERED = { ...EMPTY_STATE, facets: { status: { include: [wf.statuses[1].name], exclude: [] } }, ready: true, scope: 'demo-e002' };
const SCOPES = [
  { value: 'demo-e003', label: 'Design foundations' },
  { value: 'demo-e002', label: 'Items page' }
];

/** A search in the usual places: the field says them behind the text. */
const searching = (searchIn: DataViewState['searchIn']): DataViewState => ({ ...EMPTY_STATE, search: 'search', searchIn });
const placesSay = (words: string): Story['play'] => async ({ canvasElement }) => {
  await expect(within(canvasElement).getByRole('button', { name: words })).toBeVisible();
};

export const varSearchUsual: Story = { args: { start: searching([]) }, play: placesSay('Search in title, description') };

export const varSearchTitle: Story = { args: { start: searching(['title']) }, play: placesSay('Search in title') };

export const varSearchDescription: Story = { args: { start: searching(['body']) }, play: placesSay('Search in description') };

export const varSearchFields: Story = { args: { start: searching(['meta']) }, play: placesSay('Search in fields') };

export const varSearchEverywhere: Story = { args: { start: searching(['title', 'body', 'meta']) }, play: placesSay('Search everywhere') };

/** At 390 px the open field takes the whole row. */
export const varSearchPhone: Story = {
  args: { start: searching(['title']) },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector('[data-slot=data-view-toolbar]')!.getBoundingClientRect();
    const field = canvasElement.querySelector('[data-slot=search]')!.getBoundingClientRect();
    await expect(field.width).toBeGreaterThan(bar.width - 2);
  }
};

/** A filter, a scope and Ready are set: the chips stand below the bar, Ready is pressed, the Filter button counts the filter and the scope. */
export const stateFiltered: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page', scopes: SCOPES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // One chip per field: how many of its values show (an old include link reads as only those).
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent(`Status:1 of ${wf.statuses.length}`);
    await expect(canvas.getByTestId('scope')).toHaveTextContent('Items page');
    await expect(canvas.getByTestId('filter-ready')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: 'Filter, 2 set' })).toBeVisible();
  }
};

/** The scope is the root of the view (Waves): no scope chip, no Sort button, and Clear all keeps it. */
export const stateRooted: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page', scopes: SCOPES, rooted: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByTestId('scope')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /^Sort/ })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Filter, 1 set' }));
    await screen.findByRole('dialog', undefined, { timeout: 10000 }); // the popup loads on demand
    await expect(screen.queryByText('Scope')).toBeNull();
  }
};

/** A search the server refused before any answer: the toolbar says so in plain words with one way out, never in the server's text. */
export const stateSearchRefused: Story = {
  args: { start: { ...EMPTY_STATE, search: 'abc' }, error: 'invalid search query "abc": parse error' },
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByTestId('search-error');
    await expect(alert).toHaveTextContent('The search did not run, so the list is not filtered by it. Reload the page to try again.');
    await expect(alert).not.toHaveTextContent('parse error');
  }
};

/** The filter names an item that is not there: the way out is to clear it, with the chip below. */
export const stateFilterItemGone: Story = {
  args: { start: { ...EMPTY_STATE, scope: 'demo-gone' }, error: 'descendantsOf: unknown item "demo-gone"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('search-error')).toHaveTextContent('The item of this filter is not here any more. Clear the filter.');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear scope' }));
    await expect(canvas.queryByTestId('scope')).toBeNull();
  }
};

/** A refusal without a search text while an earlier result is on screen. */
export const stateFilterRefused: Story = {
  args: { start: { ...EMPTY_STATE, ready: true }, error: 'the store is being checked', kept: true },
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByTestId('search-error');
    await expect(alert).toHaveTextContent('The filter did not run, so the list still shows the last result. Reload the page to try again.');
  }
};

/** One reset clears the filter, the scope and Ready; its name says the scope is included. A pressed Ready shows its ring. */
export const interactionClearAll: Story = {
  args: { start: FILTERED, scopeLabel: 'Items page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(canvas.getByTestId('filter-ready')).boxShadow).not.toBe('none');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await expect(canvasElement.querySelector('[data-slot="chip"]')).toBeNull();
    await expect(canvas.queryByTestId('scope')).toBeNull();
    await expect(canvas.getByTestId('filter-ready')).toHaveAttribute('aria-pressed', 'false');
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

/** The Sort button names the order of the list, and the Sort menu says the default order in one muted line above Add sort key (beans-td3t). */
export const interactionSortOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Sort: default order' }));
    const note = await screen.findByText('Default order: status, priority, type, title', undefined, { timeout: 10000 });
    await expect(note).toBeVisible();
    await userEvent.click(await screen.findByRole('button', { name: 'Add sort key' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Sort: default order' })).toBeNull());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};

/** Blocked is a field of the Filter menu with the values Yes and No: unchecking No leaves Yes, and the chip names it. */
export const interactionBlockedField: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Filter' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Blocked/ }, { timeout: 10000 }));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'No' }));
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="chip"]')).toHaveTextContent('Blocked:Yes'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};

/** The scope is a field of the Filter menu: pick an item to limit the view to its descendants, and its chip appears below the bar. */
export const interactionScopeField: Story = {
  args: { scopes: SCOPES, scopeLabel: 'Items page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Filter' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Scope/ }, { timeout: 10000 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Items page' }));
    await waitFor(() => expect(canvas.getByTestId('scope')).toHaveTextContent('Items page'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};
