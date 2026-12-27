import { BROKEN_LINK, CONFLICTED_FILE, REDUNDANT } from '@/testing/problems';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { items, workflow } from '@/testing/items';
import { CARD_NAME_A11Y } from '@/testing/waves';

// Every item closed: the first archive status of the sample workflow is done work, the closed ones keep theirs.
const archive = workflow.statuses.filter((s) => s.archive).map((s) => s.name);
const allDone = items.map((row) => ({ ...row, status: archive.includes(row.status) ? row.status : archive[0]! }));
// Every finished item of the sample lies in the archive.
const withArchive = items.map((row) => ({ ...row, archived: archive.includes(row.status) }));
// The Roadmap view loads lazily: the first story to show it waits for its chunk.
const LAZY = { timeout: 10000 };

// The withApp decorator (.storybook/preview.tsx) renders the real route, router and stores from `parameters.app`.
const meta = {
  title: 'Pages/Items',
  parameters: { app: { url: '/items', rows: items } }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** The List view with every row of the sample data. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    // The table draws only the rows in view, so the count comes from the page's own result line; the drawn titles must be fixture titles.
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${items.length} items`));
    const titles = [...canvasElement.querySelectorAll('[data-testid="title"]')].map((el) => el.textContent);
    expect(titles.length).toBeGreaterThan(0);
    for (const title of titles) expect(items.map((i) => i.title)).toContain(title);
  }
};

/** The Roadmap view: the sample lines as a tree, the active line open, with its progress columns. The same toolbar, the view switch on Roadmap. */
export const varRoadmap: Story = {
  parameters: { app: { url: '/items?view=roadmap' } },
  play: async ({ canvas }) => {
    const grid = await canvas.findByRole('treegrid', { name: 'Roadmap' }, LAZY);
    await waitFor(() => expect(within(grid).getAllByTestId('item-row').length).toBeGreaterThan(2));
    await expect(canvas.getByRole('heading', { level: 1, name: 'Items' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'View: Roadmap' })).toBeInTheDocument();
    await expect(canvas.queryByTestId('roadmap-summary')).toBeNull();
    await expect(within(grid).getAllByRole('progressbar').length).toBeGreaterThan(0);
  }
};

/** The Waves view: the children of the scope by what blocks what. The same toolbar without scope chip and Sort, the view switch on Waves. */
export const varWaves: Story = {
  parameters: { app: { url: '/items?view=waves&scope=demo-e002' }, a11y: CARD_NAME_A11Y },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'View: Waves' }, LAZY)).toBeInTheDocument();
    await expect(await canvas.findByText(/^2 waves/, {}, LAZY)).toBeVisible();
    await expect(await canvas.findByText('Search and facets', {}, LAZY)).toBeInTheDocument();
    await expect(canvas.queryByTestId('scope')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /^Sort/ })).toBeNull();
  }
};

/** The Board view: one column per status of the sample, the milestones and epics not among the cards. The count says cards. */
export const varBoard: Story = {
  parameters: { app: { url: '/items?view=board' } },
  play: async ({ canvas, canvasElement }) => {
    const board = await canvas.findByRole('region', { name: 'Board' }, LAZY);
    await expect(canvas.getByRole('button', { name: 'View: Board' })).toBeInTheDocument();
    const cards = items.filter((row) => !workflow.types.find((type) => type.name === row.type)?.emphasis);
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${cards.length} cards`));
    await waitFor(() => expect(within(board).getAllByRole('listitem')).toHaveLength(cards.length));
  }
};

/** Ready is on (`ready=1`): the rule of the CLI leaves out the containers, the work in progress, the blocked work and what sits under a done parent. */
export const stateReady: Story = {
  parameters: { app: { url: '/items?ready=1' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByTestId('filter-ready')).toHaveAttribute('aria-pressed', 'true');
    // A container (the milestone, the epic) never counts as ready work, and the bar says how many of the items pass.
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`of ${items.length}`));
    const shown = Number(/^(\d+)/.exec(canvasElement.querySelector('[data-slot="result"]')!.textContent!)![1]);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(items.length);
  }
};

/** The drawer is open: the URL parameter `item` names the row. */
export const stateItemPreview: Story = {
  parameters: { app: { url: '/items?item=demo-f004' } },
  // The body comes from the fake's `ItemBody` answer; the check also holds the axe run back until the lazy drawer has drawn.
  play: async ({ canvas }) => {
    await canvas.findByText('one item');
  }
};

/** Three drawers deep, each from a relation of the one before (`item` repeated): the newest drawer is open, the oldest step is a spine. */
export const stateItemStacked: Story = {
  parameters: { app: { url: '/items?item=demo-e002&item=demo-f005&item=demo-t013' } },
  play: async ({ canvas }) => {
    await screen.findByRole('dialog', { name: 'Group the facets by what they narrow' }, LAZY);
    await expect(await canvas.findByRole('button', { name: 'Back to Items page' })).toBeVisible();
  }
};

/** The drawer at full width. */
export const stateItemExpanded: Story = {
  parameters: { app: { url: '/items?item=demo-t007' } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Expand' }));
    await canvas.findByRole('button', { name: 'Collapse' });
    await canvas.findByText('Goal');
  }
};

/** A project without items. */
export const stateEmpty: Story = {
  parameters: { app: { rows: [] } }
};

/** An empty project in the Roadmap view: what to do first, with its button. */
export const stateRoadmapEmpty: Story = {
  parameters: { app: { url: '/items?view=roadmap', rows: [] } },
  play: async ({ canvas }) => {
    const empty = await canvas.findByTestId('roadmap-empty', {}, LAZY);
    await expect(empty).toHaveTextContent('Create a milestone, then add work under it.');
    await expect(within(empty).getByRole('button', { name: 'New milestone' })).toBeVisible();
  }
};

/** Every line done: a line says so, and the closed group lists the lines. */
export const stateRoadmapAllDone: Story = {
  parameters: { app: { url: '/items?view=roadmap', rows: allDone } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('all-done', {}, LAZY)).toHaveTextContent('Everything is done');
  }
};

/** Done work hidden and nothing left: the way back to it. */
export const stateRoadmapHideDone: Story = {
  parameters: { app: { url: '/items?view=roadmap&hidedone=1', rows: allDone } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show done items' }, LAZY));
    await canvas.findByRole('treegrid', { name: 'Roadmap' });
  }
};

/** A search that finds nothing in the Roadmap view: what was asked and the way out. */
export const stateRoadmapNoMatches: Story = {
  parameters: { app: { url: '/items?view=roadmap&q=zzz-nothing' } },
  play: async ({ canvas }) => {
    await canvas.findByTestId('clear-search', {}, LAZY);
  }
};

/** The form of a new item (`new=1`) at the whole width; "Create" opens the item it made. */
export const stateNewItem: Story = {
  parameters: { app: { url: '/items?new=1' } },
  play: async () => {
    const form = await screen.findByRole('form', { name: 'New item' }, LAZY);
    await userEvent.type(within(form).getByRole('textbox', { name: 'Title' }), 'Export the list as CSV');
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    await screen.findByRole('dialog', { name: 'Export the list as CSV' }, LAZY);
  }
};

/** A search that finds nothing in the List: the headline, the search text and its places with the number of items searched, and the ways out. */
export const stateNoMatches: Story = {
  parameters: { app: { url: '/items?q=zzz-nothing' } },
  play: async ({ canvas }) => {
    const empty = await canvas.findByTestId('found-nothing');
    await expect(within(empty).getByRole('heading', { level: 2, name: 'No items found' })).toBeVisible();
    await expect(empty).toHaveTextContent(`Nothing in ${items.length} items matches zzz-nothing in title, description.`);
    await expect(within(empty).getAllByRole('button').map((button) => button.textContent)).toEqual(['Search everywhere', 'Clear search', 'Search the archive']);
  }
};

const openPalette = async (canvasElement: HTMLElement) => {
  await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Find an item or action' }, LAZY));
  return screen.findByRole('dialog', { name: 'Find an item or action' }, LAZY);
};

/** The command palette, opened by the search box: the pages, the other form of the Items page, Theme and Keys and legend. */
export const statePalette: Story = {
  play: async ({ canvasElement }) => {
    const palette = await openPalette(canvasElement);
    await within(palette).findByRole('option', { name: 'Show as roadmap' });
  }
};

/** The palette with a text: actions first, then the items the server search finds, the match marked. */
export const statePaletteSearch: Story = {
  play: async ({ canvasElement }) => {
    const palette = await openPalette(canvasElement);
    await userEvent.keyboard('th');
    await within(palette).findByRole('group', { name: 'Actions' });
    await waitFor(() => expect(within(palette).getByRole('group', { name: 'Items' })).toBeVisible(), LAZY);
  }
};

/** The one step of the palette so far: choosing the theme, the present one marked "now". */
export const statePaletteTheme: Story = {
  play: async ({ canvasElement }) => {
    const palette = await openPalette(canvasElement);
    await userEvent.click(await within(palette).findByRole('option', { name: 'Theme' }));
    await within(palette).findByRole('option', { name: /^System/ });
  }
};

/** Opens the palette on the open item of the URL with the keyboard. */
const openOnItem = async () => {
  await screen.findByRole('dialog', { name: 'Group the facets by what they narrow' }, LAZY);
  await userEvent.keyboard('{Control>}k{/Control}');
  return screen.findByRole('dialog', { name: 'Find an item or action' }, LAZY);
};

/** The palette over an open item: "Acts on" and the actions on it; a row that does not fit says why. */
export const statePaletteItem: Story = {
  parameters: { app: { url: '/items?item=demo-t013' } },
  play: async () => {
    const palette = await openOnItem();
    await within(palette).findByRole('option', { name: /^Set status/ });
  }
};

/** A step on the item: its statuses, the present one marked "now". */
export const statePaletteStatus: Story = {
  parameters: { app: { url: '/items?item=demo-t013' } },
  play: async () => {
    const palette = await openOnItem();
    await userEvent.click(await within(palette).findByRole('option', { name: /^Set status/ }));
    await within(palette).findByRole('option', { name: /now/ });
  }
};

/** The palette with checked rows: it names their number and offers what the bulk bar can do. */
export const statePaletteSelection: Story = {
  play: async ({ canvasElement }) => {
    const boxes = await within(canvasElement).findAllByRole('checkbox', { name: /^Select (?!all)/ }, LAZY);
    await userEvent.click(boxes[0]!);
    await userEvent.click(boxes[1]!);
    await within(canvasElement).findByTestId('bulk-count', undefined, LAZY);
    await userEvent.keyboard('{Control>}k{/Control}');
    const palette = await screen.findByRole('dialog', { name: 'Find an item or action' }, LAZY);
    await within(palette).findByText('2 selected items');
  }
};

/** The view switch: Roadmap, then List again; the search stays. */
export const stateArchive: Story = {
  parameters: { app: { url: '/archive', rows: withArchive } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Archive' })).toBeVisible();
    const count = withArchive.filter((row) => row.archived).length;
    await waitFor(() => expect(canvas.getAllByTestId('title')).toHaveLength(count), LAZY);
    await expect(canvas.queryByRole('button', { name: 'New item' })).toBeNull();
  }
};

/** `/problems`: errors before warnings in place of the items, the number of both beside the entry of the navigation. */
export const stateProblems: Story = {
  parameters: { app: { url: '/problems', rows: items, findings: [CONFLICTED_FILE, BROKEN_LINK, REDUNDANT] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: 'Rate limit' }, LAZY)).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Problems, 2 errors, 1 warning' })).toHaveAttribute('aria-current', 'page');
  }
};

/** The Archive view before anything was archived. */
export const stateArchiveEmpty: Story = {
  parameters: { app: { url: '/archive', rows: items } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'No archived items' }, LAZY)).toBeVisible();
  }
};

export const interactionSwitchView: Story = {
  parameters: { app: { url: '/items?q=drawer' } },
  play: async ({ canvas }) => {
    await canvas.findByRole('grid', { name: 'Items' });
    await userEvent.click(canvas.getByRole('button', { name: 'View: List' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Roadmap' }));
    await canvas.findByRole('treegrid', { name: 'Roadmap' }, LAZY);
    await userEvent.click(canvas.getByRole('button', { name: 'View: Roadmap' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'List' }));
    await canvas.findByRole('grid', { name: 'Items' });
  }
};

/** Every Roadmap row opens the detail beside the tree: a line, then a leaf of a feature unfolded with its toggle. */
export const interactionRoadmapOpen: Story = {
  parameters: { app: { url: '/items?view=roadmap' } },
  play: async ({ canvas }) => {
    const line = items.find((r) => r.id === 'demo-m001')!;
    const feature = items.find((r) => r.id === 'demo-f004')!;
    const leaf = items.find((r) => r.id === 'demo-t007')!;
    const grid = await canvas.findByRole('treegrid', { name: 'Roadmap' }, LAZY);
    await userEvent.click(within(grid).getByTitle(line.title));
    await screen.findByRole('dialog', { name: line.title }, LAZY);
    await userEvent.click(within(grid).getByRole('button', { name: `Expand ${feature.title}` }));
    await userEvent.click(await within(grid).findByTitle(leaf.title));
    await screen.findByRole('dialog', { name: leaf.title }, LAZY);
  }
};

/** Delete from the menu of a row: the dialog names the links, Move to trash takes the row out of the list and the message offers Undo, which brings it back. */
export const interactionDeleteRow: Story = {
  parameters: { app: { url: '/items' } },
  play: async ({ canvas }) => {
    const gone = items.find((r) => r.id === 'demo-f004')!;
    const row = await canvas.findByRole('row', { name: new RegExp(gone.title) });
    await userEvent.click(within(row).getByRole('button', { name: /Row actions/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    // One wait for the lazy flow; the answers of the fake server and the page's updates follow within the default waits.
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' }, LAZY);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Move to trash' })).toBeEnabled());
    await expect(within(dialog).getByTestId('delete-links')).toHaveTextContent('child');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    const notice = (await canvas.findByText(`Moved “${gone.title}” to the trash.`)).closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(canvas.queryByRole('row', { name: new RegExp(gone.title) })).toBeNull());
    await userEvent.click(within(notice).getByRole('button', { name: 'Undo' }));
    await expect(await canvas.findByRole('row', { name: new RegExp(gone.title) })).toBeVisible();
  }
};

/** Delete from the item menu of the drawer: the dialog opens, and Cancel closes it with the drawer still open. */
export const interactionDeleteFromDrawer: Story = {
  parameters: { app: { url: '/items?item=demo-t013' } },
  play: async () => {
    const drawer = await screen.findByRole('dialog', { name: 'Group the facets by what they narrow' }, LAZY);
    await userEvent.click(within(drawer).getByRole('button', { name: /^Actions for / }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' }, LAZY);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete item' })).toBeNull());
    await expect(screen.getByRole('dialog', { name: 'Group the facets by what they narrow' })).toBeVisible();
  }
};

/** A relation row of the open drawer opens that item as a further drawer; Escape closes the newest one. */
export const interactionItemDive: Story = {
  parameters: { app: { url: '/items?item=demo-t013' } },
  play: async () => {
    const blocker = items.find((r) => r.id === 'demo-t007')!;
    const first = await screen.findByRole('dialog', { name: 'Group the facets by what they narrow' }, LAZY);
    const row = await within(first).findByRole('row', { name: new RegExp(blocker.title) });
    await expect(within(row).getByRole('link', { name: blocker.title })).toHaveAttribute('href', expect.stringContaining('item=demo-t007'));
    await userEvent.click(row);
    await screen.findByRole('dialog', { name: blocker.title }, LAZY);
    await userEvent.keyboard('{Escape}');
    await screen.findByRole('dialog', { name: 'Group the facets by what they narrow' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: blocker.title })).toBeNull());
  }
};

/** "Create another": the next form has type, priority, parent and tags of the item before, names it and holds nothing typed. */
export const interactionCreateAnother: Story = {
  parameters: { app: { url: '/items?new=1&parent=demo-f004' } },
  play: async () => {
    const form = await screen.findByRole('form', { name: 'New item' }, LAZY);
    const title = () => within(form).getByRole('textbox', { name: 'Title' });
    const field = (name: string) => within(form).getByRole('button', { name: new RegExp(`^${name}: `) });
    const pick = async (name: string, value: string) => {
      await userEvent.click(field(name));
      await userEvent.click(await screen.findByRole('menuitemradio', { name: value }));
    };
    const another = () => within(form).getByRole('checkbox', { name: 'Create another' });
    await expect(another()).not.toBeChecked();
    await userEvent.click(another());
    // None of the three is the default.
    const { status, priority } = workflow.createDefaults;
    const type = workflow.types.at(-2)!.name;
    const low = workflow.priorities.at(-1)!.name;
    await expect(low).not.toBe(priority);
    await pick('Type', type);
    await pick('Status', workflow.statuses.find((s) => !s.archive && s.name !== status)!.name);
    await pick('Priority', low);
    await userEvent.click(within(form).getByRole('button', { name: 'Add tag' }));
    await userEvent.type(await screen.findByRole('combobox', { name: 'Add a tag' }), 'design');
    await userEvent.click(await screen.findByRole('option', { name: 'design' }));
    await userEvent.type(title(), 'First of a series{Enter}');

    await waitFor(() => expect(title()).toHaveValue(''), LAZY);
    await waitFor(() => expect(title()).toHaveFocus());
    await expect(another()).toBeChecked();
    await expect(field('Type')).toHaveAccessibleName(`Type: ${type}`);
    await expect(field('Priority')).toHaveAccessibleName(`Priority: ${low}`);
    await expect(field('Status')).toHaveAccessibleName(`Status: ${status}`);
    await expect(within(form).getByTestId('parent-field')).toHaveTextContent('Item drawer');
    await expect(within(form).getByRole('button', { name: /design/ })).toBeVisible();
    const line = form.querySelector<HTMLElement>('[aria-live="polite"]')!;
    await expect(line).toHaveTextContent(/^Created demo-n\d+ “First of a series”$/);

    // With typed input the link to the created item asks as leaving does.
    await userEvent.type(title(), 'Second');
    await userEvent.click(within(line).getByRole('button'));
    const ask = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await expect(title()).toHaveValue('Second');

    // Carried fields alone are no typed input: after the next item, Cancel closes at once.
    await userEvent.type(title(), '{Enter}');
    await waitFor(() => expect(line).toHaveTextContent(/“Second”$/), LAZY);
    await expect(title()).toHaveValue('');
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'New item' })).toBeNull());
    await expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  }
};

/** The form of a series after its first item, with the box ticked and the carried tag "design". */
const secondOfSeries = async () => {
  const form = await screen.findByRole('form', { name: 'New item' }, LAZY);
  const title = () => within(form).getByRole('textbox', { name: 'Title' });
  const another = () => within(form).getByRole('checkbox', { name: 'Create another' });
  await userEvent.click(another());
  await userEvent.click(within(form).getByRole('button', { name: 'Add tag' }));
  await userEvent.type(await screen.findByRole('combobox', { name: 'Add a tag' }), 'design');
  await userEvent.click(await screen.findByRole('option', { name: 'design' }));
  await userEvent.type(title(), 'First of a series{Enter}');
  await waitFor(() => expect(title()).toHaveValue(''), LAZY);
  return { form, title, another };
};

/** A change of a carried field is typed input and leaving asks; taken back, it is not. */
export const interactionCreateAnotherLeave: Story = {
  parameters: { app: { url: '/items?new=1' } },
  play: async () => {
    const { form } = await secondOfSeries();
    const cancel = () => userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    const asks = async () => {
      await cancel();
      const ask = await screen.findByRole('dialog', { name: 'Discard changes?' });
      await userEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull());
    };
    const addTag = async () => {
      await userEvent.click(within(form).getByRole('button', { name: 'Add tag' }));
      await userEvent.type(await screen.findByRole('combobox', { name: 'Add a tag' }), 'design');
      await userEvent.click(await screen.findByRole('option', { name: 'design' }));
    };
    const pickPriority = async (name: string) => {
      await userEvent.click(within(form).getByRole('button', { name: /^Priority: / }));
      await userEvent.click(await screen.findByRole('menuitemradio', { name }));
    };

    await userEvent.click(within(form).getByRole('button', { name: 'Remove tag design' }));
    await asks();
    await addTag();
    const { priority } = workflow.createDefaults;
    await pickPriority(workflow.priorities.at(-1)!.name);
    await asks();
    await pickPriority(priority);
    await cancel();
    await waitFor(() => expect(screen.queryByRole('form', { name: 'New item' })).toBeNull());
    await expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  }
};

/** A start from outside ("add:" of the palette) into the open form of a series is a new form: box off, "More" closed, no line. */
export const interactionCreateAnotherOutside: Story = {
  parameters: { app: { url: '/items?new=1' } },
  play: async () => {
    const { form, title, another } = await secondOfSeries();
    const more = () => within(form).getByRole('button', { name: 'More' });
    await userEvent.click(more());
    await expect(more()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Control>}k{/Control}');
    const palette = await screen.findByRole('dialog', { name: 'Find an item or action' }, LAZY);
    await userEvent.type(within(palette).getByRole('combobox'), 'add: Outside');
    await within(palette).findByRole('option', { name: /Outside/ });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(title()).toHaveValue('Outside'), LAZY);
    await expect(another()).not.toBeChecked();
    await expect(more()).toHaveAttribute('aria-expanded', 'false');
    await expect(within(form).queryByRole('button', { name: 'Remove tag design' })).toBeNull();
    await expect(form.querySelector('[aria-live="polite"][aria-atomic]')).toBeEmptyDOMElement();
  }
};
