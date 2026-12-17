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

/** The light, dark and system choice of the shell. */
export class ThemeControlPage {
  constructor(private page: Page) {}

  group = () => this.page.getByRole('radiogroup', { name: 'Theme' });
  choose = (name: 'Light' | 'Dark' | 'System') => this.group().getByText(name, { exact: true }).click();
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
  /** The row of the open item. */
  selectedRow = () => this.page.locator('tbody tr[aria-selected="true"]');
  details = (): Locator => this.page.getByTestId('details');
}

/** The app at `base`, with its page objects. */
export class App {
  readonly shell: ShellPage;
  readonly connection: ConnectionIndicator;
  readonly items: ItemsPage;
  readonly theme: ThemeControlPage;

  constructor(
    readonly page: Page,
    readonly base: string
  ) {
    this.shell = new ShellPage(page);
    this.connection = new ConnectionIndicator(page);
    this.items = new ItemsPage(page);
    this.theme = new ThemeControlPage(page);
  }

  goto = (path = '/') => this.page.goto(`${this.base}${path}`);
  url = (path: string) => `${this.base}${path}`;
}
