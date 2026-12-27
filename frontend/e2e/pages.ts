import { expect, type Locator, type Page, type Route } from '@playwright/test';

/** Page objects: the only place that knows a selector. A spec asks them for locators and actions. */

/** The frame around every page: navigation and links. */
export class ShellPage {
  constructor(private page: Page) {}

  navLink = (name: string) => this.page.getByRole('navigation').getByRole('link', { name });

  /** Every href on the page. */
  hrefs = () => this.page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));

  /** The navigation of the window's width: the sidebar on a desktop (expanded) and a tablet (collapsed), the bottom bar on a phone. */
  navigation = () => this.page.getByRole('navigation', { name: 'Main' });
  /** The expanded sidebar (glyphs with names) and the collapsed one (glyphs only): the same part, told apart by `data-collapsed`. */
  sidebar = () => this.page.locator('[data-testid=sidebar][data-collapsed=false]');
  collapsedSidebar = () => this.page.locator('[data-testid=sidebar][data-collapsed=true]');
  bottomBar = () => this.page.getByTestId('bottom-navigation');
  navLinkNames = () => this.navigation().getByRole('link').allTextContents();
  /** The toggle at the top of the navigation column: "Collapse navigation" in the expanded sidebar, "Expand navigation" in the collapsed one. */
  collapse = () => this.page.getByRole('button', { name: 'Collapse navigation' });
  expand = () => this.page.getByRole('button', { name: 'Expand navigation' });
}

/** The light, dark and system choice of the shell, the first entry of the app settings menu. */
export class ThemeControlPage {
  constructor(private page: Page) {}

  /** The cog that opens the app settings. */
  settings = () => this.page.getByRole('button', { name: 'App settings' });
  group = () => this.page.getByRole('group', { name: 'Theme' });
  /** One choice of the open menu: Light, Dark or System; `aria-checked` marks the active one. */
  option = (name: 'Light' | 'Dark' | 'System') => this.group().getByRole('menuitemradio', { name });
  /** Opens the app settings, picks the theme and closes the menu again. */
  choose = async (name: 'Light' | 'Dark' | 'System') => {
    await this.settings().click();
    await this.option(name).click();
    await this.page.keyboard.press('Escape');
    await this.group().waitFor({ state: 'hidden' });
  };
  /** The class `dark` on the root element, which the stylesheet reads. */
  isDark = () => this.page.locator('html').evaluate((el) => el.classList.contains('dark'));
  /** The page background as painted: 0 is black, 1 is white. A canvas turns any CSS colour (oklch included) into pixels. */
  lightness = () =>
    this.page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.fillStyle = getComputedStyle(document.body).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    });
}

/**
 * The live-connection indicator of the shell. The shell must render it with
 * `data-testid="connection"` and the state in `data-state` (`live`, `stale`, `read-only`).
 */
export class ConnectionIndicator {
  constructor(private page: Page) {}

  root = () => this.page.getByTestId('connection');
  state = () => this.root().getAttribute('data-state');
}

/** The items table and the drawer that opens from it. */
export class ItemsPage {
  constructor(private page: Page) {}

  /** A row of the DOM table (the modal drawer hides the list from the accessibility tree). */
  // By the title cell: the blocked mark of another row names this item too.
  domRow = (title: string) => this.page.locator('tbody tr').filter({ has: this.page.getByTestId('title').filter({ hasText: title }) });
  row = (title: string | RegExp) => this.page.getByRole('row', { name: title });
  select = (title: string | RegExp) => this.row(title).click();

  /** The items table by its name, and the status sections in it. */
  table = () => this.page.getByRole('grid', { name: 'Items' });
  sections = () => this.page.getByTestId('section');
  /** The names the badges of a row show, as `{ status, type, priority }`. */
  badges = async (title: string | RegExp) => {
    const row = this.row(title);
    const [status, type, priority] = await Promise.all(
      ['status', 'type', 'priority'].map((id) => row.getByTestId(id).textContent())
    );
    return { status: status?.trim(), type: type?.trim(), priority: priority?.trim() };
  };

  drawer = () => this.page.getByRole('dialog');
  drawerTitle = (title: string) => this.drawer().getByText(title, { exact: true });
  closeButton = () => this.drawer().getByRole('button', { name: 'Close' });
  /** One drawer of a stack, by the title of its item (a stack holds several dialogs). */
  drawerOf = (title: string) => this.page.getByRole('dialog', { name: title, exact: true });
  /** An earlier step of the stack: a spine beside the drawers (desk) or a line above the sheet (phone). */
  spine = (title: string) => this.page.getByRole('button', { name: `Back to ${title}`, exact: true });
  /** A step of the path above the title of the expanded drawer. */
  pathStep = (title: string) => this.page.getByRole('navigation', { name: 'Path' }).getByRole('button', { name: title });
  /** The link a relation row of a drawer holds: its title, with the address of the item. */
  relation = (drawer: string, title: string) => this.drawerOf(drawer).getByRole('row', { name: new RegExp(title) }).getByRole('link', { name: title });
  /** The row of the open item. */
  selectedRow = () => this.page.locator('tbody tr[aria-current="true"]');
  details = (): Locator => this.page.getByTestId('details');
  /** The menu button of a row of the table (the DOM table: the modal drawer hides the list from the accessibility tree). */
  rowMenu = (title: string) => this.domRow(title).getByRole('button', { name: /Row actions/ });
  /** The menu of the head; the child rows have menus of their own below it. */
  drawerMenu = () => this.drawer().getByRole('button', { name: /^Actions for / }).first();
  /** An entry of the open menu. */
  menuEntry = (name: string | RegExp) => this.page.getByRole('menuitem', { name });
  /** Escape on an open row or item menu: only once the focus is in it, else the key reaches the drawer too. */
  closeMenu = async () => {
    await expect(this.page.locator('[role="menu"]:focus, [role="menu"] :focus')).toHaveCount(1);
    await this.page.keyboard.press('Escape');
  };
  /** The delete dialog and what it holds. */
  deleteDialog = () => this.page.getByRole('dialog', { name: 'Delete item' });
  /** The message after a delete (and after Undo): a live region in the bottom corner. */
  notice = () => this.page.getByRole('status').filter({ hasText: /to the trash|Restored|Could not restore/ });
  /** Whether the focus is in the items list. */
  listHoldsFocus = () => this.page.evaluate(() => !!document.activeElement?.closest('table, [role="grid"]'));
  /** The view switch in the toolbar: one dropdown button named for the shown view ("View: List"). */
  viewSwitch = () => this.page.getByRole('button', { name: /^View: / });
  /** Opens the view switch and picks a view. */
  async switchView(name: 'List' | 'Roadmap') {
    await this.viewSwitch().click();
    await this.page.getByRole('menuitemradio', { name }).click();
  }
}

/** The boxes of the items table and the bar above the list that changes the checked rows (desk only). */
export class BulkBarPage {
  constructor(private page: Page) {}

  box = (title: string) => this.page.getByRole('checkbox', { name: `Select ${title}`, exact: true });
  /** The box of a status section: it takes the section's items. */
  groupBox = (status: string) => this.page.getByRole('checkbox', { name: `Select all ${status}`, exact: true });
  /** The box in the table head: every item of the current result. */
  headerBox = () => this.page.getByRole('checkbox', { name: 'Select all rows' });
  /** The opacity a box is painted with: 0 while it waits for a hover or a focus. */
  boxOpacity = (title: string) => this.box(title).evaluate((el) => getComputedStyle(el).opacity);

  bar = () => this.page.getByRole('region', { name: 'Bulk changes' });
  count = () => this.page.getByTestId('bulk-count');
  clear = () => this.bar().getByRole('button', { name: 'Clear' });
  /** The same button once nothing is checked. */
  close = () => this.bar().getByRole('button', { name: 'Close' });
  /** The menus that do not fit the row are in "More". */
  more = () => this.bar().getByRole('button', { name: 'More' });
  /** The button of one menu of the bar: Status, Type, Priority, Tags, Parent, Blocked by, Blocking. */
  action = (name: string) => this.bar().getByRole('button', { name, exact: true });
  menu = (name: string) => this.page.getByRole('menu', { name });
  /** One value of an open Status, Type or Priority menu. */
  choice = (value: string) => this.page.getByRole('menuitem', { name: new RegExp(`^${value}\\s*changes`) });
  /** The open panel under Tags, Parent, Blocked by or Blocking. */
  panel = (name: string) => this.page.getByRole('dialog', { name, exact: true });
  option = (name: string | RegExp) => this.page.getByRole('option', { name });
  options = () => this.page.getByRole('option');

  tagField = () => this.panel('Tags').getByRole('combobox', { name: 'Add a tag to the checked items' });
  tagOption = (tag: string) => this.option(new RegExp(`^${tag}\\s*changes`));
  /** A row "Remove a tag" of the Tags panel: the tag and how many checked items have it. */
  removeTag = (tag: string) => this.panel('Tags').getByRole('button', { name: new RegExp(`^${tag}\\s*on \\d+ items?$`) });

  parentField = () => this.panel('Parent').getByRole('combobox', { name: 'Parent of the checked items' });
  parentScope = () => this.page.getByTestId('picker-scope');
  noParent = () => this.panel('Parent').getByRole('button', { name: 'No parent' });

  linkField = (label: 'Blocked by' | 'Blocking') => this.panel(label).getByRole('combobox', { name: `Add ${label.toLowerCase()}` });
  /** The rows "Remove ..." of a link panel: each linked item and how many checked items are linked to it. */
  removeLinks = (label: 'Blocked by' | 'Blocking') => this.panel(label).getByRole('button');

  done = () => this.page.getByTestId('bulk-done');
  created = () => this.page.getByTestId('bulk-created');
  problem = () => this.page.getByTestId('bulk-problem');
  failures = () => this.page.getByTestId('bulk-failure');
  /** The one text of refusals that are all alike. */
  shared = () => this.page.getByTestId('bulk-shared');
  again = () => this.bar().getByRole('button', { name: 'Apply again' });
  dismiss = () => this.bar().getByRole('button', { name: 'Dismiss' });
  undo = () => this.page.getByTestId('bulk-undo');
}

/** The Trash page (`/trash`): the deleted items, Restore on each, Empty trash behind a confirmation. */
export class TrashPage {
  constructor(private page: Page) {}

  list = () => this.page.getByRole('grid', { name: 'Trashed items' });
  entries = () => this.page.getByTestId('trashed-item');
  entry = (title: string) => this.entries().filter({ hasText: title });
  restore = (title: string) => this.entry(title).getByRole('button', { name: /^Restore / });
  empty = () => this.page.getByText('The trash is empty.');
  emptyButton = () => this.page.getByRole('button', { name: 'Empty trash', exact: true });
  emptyDialog = () => this.page.getByRole('dialog', { name: 'Empty the trash?' });
  result = () => this.page.getByTestId('trash-result');
}

/** The Roadmap view of the items page (`/items?view=roadmap`): the tree of lines, the settings and the help. */
export class RoadmapPage {
  constructor(private page: Page) {}

  grid = () => this.page.getByRole('treegrid', { name: 'Roadmap' });
  /** The tree row whose title is `title` (an item, a group or a run). */
  row = (title: string) => this.grid().getByRole('row').filter({ has: this.page.getByTitle(title, { exact: true }) });
  settings = () => viewButton(this.page);
  setting = (name: string) => this.page.getByRole('menuitemcheckbox', { name });
  helpButton = () => this.page.getByRole('button', { name: 'Keys and legend (?)' });
  help = () => this.page.getByRole('dialog', { name: 'Keys and legend' });
}

/** Editing in the drawer: the status menu of the head, the pencil and the edit form, the conflict banner, the item dialogs. */
export class EditPage {
  constructor(private page: Page) {}

  /** The button of a value menu: "Status: todo" in the head, "Type: task" and "Priority: high" in the form. */
  menuButton = (field: string) => this.page.getByRole('button', { name: new RegExp(`^${field}: `) });
  /** The values of the open value menu. */
  choices = () => this.page.getByRole('menuitemradio');
  choice = (name: string) => this.page.getByRole('menuitemradio', { name, exact: true });
  /** Opens the value menu of `field` and picks `name`. */
  async pick(field: string, name: string) {
    await this.menuButton(field).click();
    await this.choice(name).click();
  }
  pencil = () => this.page.getByRole('button', { name: 'Edit item', exact: true });
  form = () => this.page.getByRole('form', { name: 'Edit item' });
  title = () => this.form().getByRole('textbox', { name: 'Title' });
  save = () => this.form().getByRole('button', { name: 'Save' });
  cancel = () => this.form().getByRole('button', { name: 'Cancel' });
  banner = () => this.page.getByTestId('conflict-banner');
  bannerButton = (name: 'Reload' | 'Show differences' | 'Keep mine') => this.banner().getByRole('button', { name });
  differences = () => this.page.getByTestId('conflict-difference');
  /** A refused write, or an item that left the list under a change. */
  notice = () => this.page.getByTestId('write-notice');
  discardDialog = () => this.page.getByRole('dialog', { name: 'Discard changes?' });
  addTag = () => this.form().getByRole('button', { name: 'Add tag' });
  tagField = () => this.page.getByRole('combobox', { name: 'Add a tag' });
  tagChip = (tag: string) => this.form().getByTestId('tag-chip').filter({ hasText: new RegExp(`^${tag}$`) });
  removeTag = (tag: string) => this.form().getByRole('button', { name: `Remove tag ${tag}` });
  option = (name: string | RegExp) => this.page.getByRole('option', { name });
  parentField = () => this.form().getByTestId('parent-field');
  changeParent = () => this.form().getByRole('button', { name: /^(Change parent|Set parent)$/ });
  removeParent = () => this.form().getByRole('button', { name: 'Remove parent' });
  parentInput = () => this.page.getByRole('combobox', { name: 'Find parent' });
  pickerScope = () => this.page.getByTestId('picker-scope');
  closeDialog = (kind: 'Complete' | 'Scrap') => this.page.getByRole('dialog', { name: `${kind} item` });
}

/** The fields of a write: the item's file as `lif show --meta` prints it. */
export const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

/** Answers every write of `operation` (`UpdateItem`, `CompleteItem`, ...) with `respond` instead of the server. */
export const answerWrites = (page: Page, operation: string, respond: (route: Route) => Promise<void>) =>
  page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    async (route) => {
      if (route.request().method() === 'POST' && (route.request().postData() ?? '').includes(`mutation ${operation}`)) await respond(route);
      else await route.fallback();
    }
  );

/** A refusal of the server with `message` (`VALIDATION_ERROR`). */
export const refusal = (message: string) => (route: Route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, errors: [{ message, extensions: { code: 'VALIDATION_ERROR' } }] }) });

/**
 * Answers a search for a text that holds `text` with an error frame, everything else goes to the server. No text
 * makes the real server refuse a search (half-typed input finds its words, a text without words finds nothing),
 * so this is the only way to the error a search can still meet, such as an index that does not build.
 */
export async function refuseSearch(page: Page, text: string, message: string) {
  await page.routeWebSocket(
    () => true,
    (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((raw) => {
        const sent = JSON.parse(String(raw)) as { id?: string; type: string; payload?: { variables?: { filter?: { search?: string } } } };
        if (sent.type === 'subscribe' && sent.payload?.variables?.filter?.search?.includes(text)) ws.send(JSON.stringify({ id: sent.id, type: 'error', payload: [{ message }] }));
        else server.send(raw);
      });
      server.onMessage((raw) => ws.send(raw));
    }
  );
}

/** Holds the live events of the server back until `release`: a foreign write reaches the file, the page does not see it yet. */
export async function holdFeed(page: Page) {
  let held = false;
  const buffer: (() => void)[] = [];
  const delivered: string[] = [];
  await page.routeWebSocket(
    () => true,
    (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => server.send(message));
      const forward = (message: string | Buffer) => {
        delivered.push(String(message));
        ws.send(message);
      };
      server.onMessage((message) => (held ? buffer.push(() => forward(message)) : forward(message)));
    }
  );
  return {
    hold: () => {
      held = true;
    },
    release: () => {
      held = false;
      buffer.splice(0).forEach((send) => send());
    },
    /** Resolves once a live event with the item's etag in the file has reached the page. */
    caughtUp: async (lif: { graphql: <T>(query: string) => Promise<T> }, id: string) => {
      await expect
        .poll(async () => {
          const { item } = await lif.graphql<{ item: { etag: string } }>(`{ item(id: "${id}") { etag } }`);
          return delivered.some((message) => message.includes(item.etag));
        })
        .toBe(true);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
  };
}

/** The app at `base`, with its page objects. */
export class App {
  readonly shell: ShellPage;
  readonly connection: ConnectionIndicator;
  readonly items: ItemsPage;
  readonly roadmap: RoadmapPage;
  readonly trash: TrashPage;
  readonly bulk: BulkBarPage;
  readonly theme: ThemeControlPage;
  readonly edit: EditPage;

  constructor(
    readonly page: Page,
    readonly base: string
  ) {
    this.shell = new ShellPage(page);
    this.connection = new ConnectionIndicator(page);
    this.items = new ItemsPage(page);
    this.roadmap = new RoadmapPage(page);
    this.trash = new TrashPage(page);
    this.bulk = new BulkBarPage(page);
    this.theme = new ThemeControlPage(page);
    this.edit = new EditPage(page);
  }

  goto = (path = '/') => this.page.goto(`${this.base}${path}`);
  url = (path: string) => `${this.base}${path}`;
}

/** The search, filter and sort bar of the items page (the FEK data-view toolbar and the lif switches next to it). */
export class ItemToolbarPage {
  constructor(private page: Page) {}

  search = () => this.page.getByRole('searchbox', { name: 'Search this list' });
  /** The search field of the compact bar is closed behind the magnifier until it is pressed (or a text is set): opens it and returns it. */
  async openSearch() {
    const box = this.search();
    if (!(await box.isVisible())) await this.page.getByRole('button', { name: 'Search this list' }).click();
    return box;
  }
  /** "N items", or "N of M" while something narrows the view. */
  count = () => this.page.locator('[data-slot="result"]');
  private group = () => this.page.getByRole('group', { name: 'Filter and sort' });
  filterButton = () => this.group().getByRole('button', { name: /^Filter/ });
  sortButton = () => this.group().getByRole('button', { name: /^Sort/ });
  private popup = (name: string) => this.page.getByRole('dialog', { name });
  ready = () => this.page.getByTestId('filter-ready');
  scope = () => this.page.getByTestId('scope');
  /** The reset of the toolbar (FoundNothing has one of the same name). */
  clearAll = () => this.page.locator('[data-slot="data-view-toolbar"]').getByRole('button', { name: 'Clear all' });
  chips = () => this.page.locator('[data-slot="chip"]');

  /** Opens the Filter popover on the values of `field` (`Status`, `Type`, `Priority`, `Tags`). */
  async openField(field: string) {
    await this.filterButton().click();
    await this.popup('Filter').getByRole('list', { name: 'Fields' }).getByRole('button', { name: new RegExp(`^${field}`) }).click();
  }
  /** The checkbox of a value in the open popover: checked means the value shows. */
  valueBox = (value: string) => this.page.getByRole('checkbox', { name: value, exact: true });
  /** The All box above the values: it checks or unchecks every value of the field. */
  allBox = () => this.page.getByRole('checkbox', { name: 'All', exact: true });
  /** The number shown beside a value in the open popover. */
  valueCount = (field: string, value: string) =>
    this.page
      .getByRole('list', { name: field, exact: true })
      .getByRole('listitem')
      .filter({ has: this.valueBox(value) })
      .locator(':scope > span[aria-hidden]');
  /** Closes the open popover and waits for it to go: Base UI gives the focus back to the trigger only after its exit animation. */
  async close() {
    await this.page.keyboard.press('Escape');
    await this.page.locator('[role="dialog"][aria-label="Filter"], [role="dialog"][aria-label="Sort"]').waitFor({ state: 'detached' });
  }

  /** The sort keys of the open Sort popover are set one by one: `keys` are field titles, a leading `-` means descending. */
  async sortBy(...keys: string[]) {
    await this.sortButton().click();
    const popup = this.popup('Sort');
    const set = await popup.getByRole('listitem').count();
    for (let i = set; i < keys.length; i++) await popup.getByRole('button', { name: 'Add sort key' }).click();
    for (let i = 0; i < keys.length; i++) {
      const desc = keys[i]!.startsWith('-');
      await popup.getByRole('combobox', { name: `Field of sort key ${i + 1}` }).selectOption({ label: keys[i]!.replace(/^-/, '') });
      const direction = popup.getByRole('button', { name: new RegExp(`^Direction of sort key ${i + 1}`) });
      if (((await direction.getAttribute('aria-label')) ?? '').endsWith('descending') !== desc) await direction.click();
    }
    await this.close();
  }
}

/** The head of a column of the Board, the button of its menu. */
export const columnHead = (page: Page, status: string) => page.getByRole('button', { name: new RegExp(`^${status}, \\d+ cards?, column menu$`) });

/** Opens the menu of a Board column and returns its entry `name`. */
export async function columnEntry(page: Page, status: string, name: string): Promise<Locator> {
  await columnHead(page, status).click();
  return page.getByRole('menuitem', { name, exact: true });
}

/** The button of the shown view in the toolbar: the views, "Columns" and the options of the view. */
export const viewButton = (page: Page) => page.getByRole('button', { name: /^View: / });

/** Opens the checks of "Columns", a submenu of the view button. */
export async function openColumns(page: Page) {
  await viewButton(page).click();
  await page.getByRole('menuitem', { name: /^Columns/ }).click();
}

/** Closes the checks and the view menu behind them. */
export async function closeColumns(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}
