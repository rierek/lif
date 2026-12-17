import type { Locator, Page } from '@playwright/test';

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

  drawerTitle = (title: string) => this.page.getByRole('dialog').getByText(title, { exact: true });
  details = (): Locator => this.page.getByTestId('details');
}

/** The app at `base`, with its page objects. */
export class App {
  readonly shell: ShellPage;
  readonly connection: ConnectionIndicator;
  readonly items: ItemsPage;

  constructor(
    readonly page: Page,
    readonly base: string
  ) {
    this.shell = new ShellPage(page);
    this.connection = new ConnectionIndicator(page);
    this.items = new ItemsPage(page);
  }

  goto = (path = '/') => this.page.goto(`${this.base}${path}`);
  url = (path: string) => `${this.base}${path}`;
}
