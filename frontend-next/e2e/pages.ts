import { expect, type Locator, type Page } from '@playwright/test';

/** Page objects: the only place that knows a selector. A spec asks them for locators and actions. */

/** The frame around every page: navigation and links. */
export class ShellPage {
  constructor(private page: Page) {}

  navLink = (name: string) => this.page.getByRole('navigation').getByRole('link', { name });

  /** Every href on the page. */
  hrefs = () => this.page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));

  /** The navigation that is on screen (the sidebar on the desk, the bottom bar on the phone), if any. */
  navigation = () => this.page.getByRole('navigation', { name: 'Main' });
  /** The sidebar and the bottom bar by position, to tell them apart when both exist in the DOM. */
  sidebar = () => this.page.locator('aside');
  bottomBar = () => this.page.locator('nav.fixed');
  navLinkNames = () => this.navigation().getByRole('link').allTextContents();
}

/** The light, dark and system choice of the shell. */
export class ThemeControlPage {
  constructor(private page: Page) {}

  group = () => this.page.getByRole('radiogroup', { name: 'Theme' });
  /** The gear button of the phone header; the choice sits behind it. */
  gear = () => this.page.getByRole('button', { name: 'Settings' });
  /** Opens the choice where it hides behind the gear (a phone); a sidebar shows it already. */
  open = async () => {
    if (!(await this.group().isVisible())) await this.gear().click();
    await expect(this.group()).toBeVisible();
  };
  choose = async (name: 'Light' | 'Dark' | 'System') => {
    await this.open();
    await this.group().getByText(name, { exact: true }).click();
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
  domRow = (title: string) => this.page.locator('tbody tr', { hasText: title });
  row = (title: string | RegExp) => this.page.getByRole('row', { name: title });
  select = (title: string | RegExp) => this.row(title).click();

  /** The items table by its name, and the status sections in it. */
  table = () => this.page.getByRole('grid', { name: 'Items' });
  sections = () => this.page.getByTestId('section');
  /** The names the badges of a row show, as `{ status, type, priority }`; a grouped table shows the status in the heading above the row, the default priority shows `''`. */
  badges = async (title: string | RegExp) => {
    const row = this.row(title);
    const heading = row.locator('xpath=preceding-sibling::tr[.//*[@data-testid="section"]][1]').getByTestId('section');
    const [status, type, priority] = await Promise.all([
      heading.getAttribute('data-status'),
      ...['type', 'priority'].map(async (id) => {
        const cell = row.getByTestId(id);
        return (await cell.count()) > 0 ? cell.textContent() : ''; // the default priority leaves its cell empty
      })
    ]);
    return { status, type: type?.trim(), priority: priority?.trim() };
  };

  drawer = () => this.page.getByRole('dialog');
  /** The heading of the drawer: its name is the stored title, the button and field inside it come from `ItemEditPage`. */
  drawerTitle = (title: string) => this.drawer().getByRole('heading', { name: title, exact: true });
  closeButton = () => this.drawer().getByRole('button', { name: 'Close' });
  /** The row of the open item. */
  selectedRow = () => this.page.locator('tbody tr[aria-selected="true"]');
  details = (): Locator => this.page.getByTestId('details');

  /** The Complete and Scrap row of the drawer, and its two buttons. */
  actions = () => this.drawer().getByTestId('item-actions');
  completeButton = () => this.actions().getByRole('button', { name: 'Complete' });
  scrapButton = () => this.actions().getByRole('button', { name: 'Scrap' });
  deleteButton = () => this.actions().getByRole('button', { name: 'Delete' });
}

/** The checkboxes of the items table and the bar above it. */
export class BulkPage {
  constructor(private page: Page) {}

  bar = () => this.page.getByRole('region', { name: 'Bulk changes' });
  /** "N selected". */
  count = () => this.bar().getByTestId('bulk-count');
  clear = () => this.bar().getByRole('button', { name: 'Clear' });
  box = (title: string) => this.page.getByRole('checkbox', { name: `Select ${title}`, exact: true });
  headerBox = () => this.page.getByRole('checkbox', { name: 'Select all rows' });
  /** A field button of the bar ("Status") and one value of its open menu; the menuitem's name is the value and its preview. */
  action = (name: string) => this.bar().getByRole('button', { name, exact: true });
  menu = (name: string) => this.page.getByRole('menu', { name });
  choice = (value: string) => this.page.getByRole('menuitem', { name: new RegExp(`^${value} changes`) });
  /** The tag fields of the bar ("Add tag", "Remove tag") and one of their options by tag. */
  tagField = (name: 'Add tag' | 'Remove tag') => this.bar().getByRole('combobox', { name });
  tagOption = (tag: string) => this.page.getByRole('option', { name: new RegExp(`^${tag} changes`) });
  /** The parent picker of the bar: its popup (named by the bar's button), its input, and its parts. */
  parentPicker = () => this.page.getByRole('dialog', { name: 'Parent of the checked items' });
  parentField = () => this.parentPicker().getByRole('combobox', { name: 'Parent' });
  parentScope = () => this.parentPicker().getByTestId('picker-scope');
  /** The popup of "Blocked by" or "Blocking": its Add and Remove fields (named "Add blocked by", "Remove blocking" ...). */
  linkPicker = (label: 'Blocked by' | 'Blocking') => this.page.getByRole('dialog', { name: `Links ${label} of the checked items` });
  /** The line that says what the last action created. */
  created = () => this.bar().getByTestId('bulk-created');
  /** The polite "Changed N items" line, and the alert of a refusal or a stop with its failed items. */
  done = () => this.bar().getByTestId('bulk-done');
  /** The bar's Undo button, while the last bulk change can be taken back. */
  undo = () => this.bar().getByTestId('bulk-undo');
  problem = () => this.bar().getByTestId('bulk-problem');
  failures = () => this.bar().getByTestId('bulk-failure');
  again = () => this.bar().getByRole('button', { name: 'Apply again' });
}

/** The field controls of the open drawer and what a refused or conflicting write shows. */
export class ItemEditPage {
  constructor(private page: Page) {}

  private drawer = () => this.page.getByRole('dialog');
  /** The button of a field menu in the header: `Status`. */
  menuButton = (field: string) => this.drawer().getByTestId(`${field.toLowerCase()}-menu`);
  /** The open menu of a field and its choices. */
  menu = (field: string) => this.page.getByRole('menu', { name: field });
  choice = (field: string, name: string) => this.menu(field).getByRole('menuitemradio', { name, exact: true });
  /** Opens the menu of a field and picks a choice. */
  async pick(field: string, name: string) {
    await this.menuButton(field).click();
    await this.choice(field, name).click();
  }

  /** The tags of the open item: the combobox, its chips (by the name of their remove button), and its options. */
  tags = () => this.drawer().getByRole('combobox', { name: 'Tags' });
  tagChip = (tag: string) => this.drawer().getByRole('button', { name: `Remove ${tag}` });
  tagOption = (name: string | RegExp) => this.page.getByRole('option', { name });

  /** The title: the button that opens the field, and the field. */
  titleButton = () => this.drawer().getByRole('button', { name: 'Edit title' });
  titleField = () => this.drawer().getByRole('textbox', { name: 'Title' });

  /** The message of a refused write, below the header. */
  notice = () => this.drawer().getByTestId('write-notice');
  banner = () => this.drawer().getByTestId('conflict-banner');
  bannerButton = (name: 'Reload' | 'Show differences' | 'Hide differences' | 'Keep mine') => this.banner().getByRole('button', { name });
  differences = () => this.banner().getByTestId('conflict-difference');
}

/** The app at `base`, with its page objects. */
export class App {
  readonly shell: ShellPage;
  readonly connection: ConnectionIndicator;
  readonly items: ItemsPage;
  readonly theme: ThemeControlPage;
  readonly edit: ItemEditPage;
  readonly bulk: BulkPage;

  constructor(
    readonly page: Page,
    readonly base: string
  ) {
    this.shell = new ShellPage(page);
    this.connection = new ConnectionIndicator(page);
    this.items = new ItemsPage(page);
    this.theme = new ThemeControlPage(page);
    this.edit = new ItemEditPage(page);
    this.bulk = new BulkPage(page);
  }

  goto = (path = '/') => this.page.goto(`${this.base}${path}`);
  url = (path: string) => `${this.base}${path}`;
}

/** The search, filter and sort bar of the items page (the FEK data-view toolbar and the lif switches next to it). */
export class FindBarPage {
  constructor(private page: Page) {}

  search = () => this.page.getByRole('searchbox', { name: 'Search items' });
  /** "N items", or "N of M" while something narrows the view. */
  count = () => this.page.locator('[data-slot="result"]');
  private group = () => this.page.getByRole('group', { name: 'Filter and sort' });
  filterButton = () => this.group().getByRole('button', { name: /^Filter/ });
  sortButton = () => this.group().getByRole('button', { name: /^Sort/ });
  private popup = (name: string) => this.page.getByRole('dialog', { name });
  blocked = () => this.page.getByTestId('filter-blocked');
  blocking = () => this.page.getByTestId('filter-blocking');
  scope = () => this.page.getByTestId('scope');
  clearAll = () => this.page.getByRole('button', { name: 'Clear all' });
  chips = () => this.page.locator('[data-slot="chip"]');

  /** Opens the Filter popover on the values of `field` (`Status`, `Type`, `Priority`, `Tags`). */
  async openField(field: string) {
    await this.filterButton().click();
    await this.popup('Filter').getByRole('list', { name: 'Fields' }).getByRole('button', { name: new RegExp(`^${field}`) }).click();
  }
  /** The Only or Not button of a value in the open popover. */
  valueButton = (kind: 'Only' | 'Not', value: string) => this.page.getByRole('button', { name: `${kind} ${value}`, exact: true });
  /** The number shown beside a value in the open popover. */
  valueCount = (field: string, value: string) =>
    this.page
      .getByRole('list', { name: field, exact: true })
      .getByRole('listitem')
      .filter({ has: this.valueButton('Only', value) })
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
