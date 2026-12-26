import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { ItemToolbarPage } from './pages';

// By the title cell: the blocked mark of another row names its blocker.
const row = (page: Page, title: string | RegExp) => page.getByRole('row').filter({ has: page.getByTestId('title').filter({ hasText: title }) });
const count = (page: Page) => find(page).count();

const find = (page: Page) => new ItemToolbarPage(page);

test.describe('facets and filters', () => {
  test('a status value is unchecked to hide it; one chip reads how many values show and goes into the URL as an exclude', async ({ page, lif }) => {
    await lif.create('Todo task', { status: 'todo' });
    await lif.create('Doing task', { status: 'in-progress' });
    await lif.create('Draft task', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('3 items');

    await find(page).openField('Status');
    await expect(find(page).allBox()).toBeChecked();
    await find(page).valueBox('draft').click();
    await expect(find(page).valueBox('draft')).not.toBeChecked();
    await expect(find(page).allBox()).toHaveAttribute('aria-checked', 'mixed');
    // The popover makes the rows behind it inert: look at them once it is closed.
    await find(page).close();
    await expect(row(page, /Draft task/)).toHaveCount(0);
    await expect(row(page, /Todo task/)).toBeVisible();
    await expect(count(page)).toHaveText('2 of 3');
    await expect(find(page).chips()).toHaveCount(1);
    await expect(find(page).chips()).toContainText('Status:4 of 5');
    expect(new URL(page.url()).searchParams.getAll('x.status')).toEqual(['draft']);

    // A second value, then All checks every value again (no chip), then All again is None.
    await find(page).openField('Status');
    await find(page).valueBox('todo').click();
    await expect(find(page).valueBox('todo')).not.toBeChecked();
    await expect(find(page).valueBox('draft')).not.toBeChecked();
    await expect(count(page)).toHaveText('1 of 3');
    await find(page).allBox().click();
    await expect(find(page).allBox()).toBeChecked();
    await expect(find(page).chips()).toHaveCount(0);
    await expect(count(page)).toHaveText('3 items');
    await find(page).allBox().click();
    await expect(find(page).allBox()).not.toBeChecked();
    await find(page).close();
    await expect(find(page).chips()).toContainText('Status:0 of 5');
    await expect(page.getByTestId('found-nothing')).toBeVisible();

    // The chip's button gives the field all its values back.
    await page.getByRole('button', { name: 'Show all Status' }).click();
    await expect(find(page).chips()).toHaveCount(0);
    await expect(count(page)).toHaveText('3 items');

    await find(page).openField('Status');
    await find(page).valueBox('draft').click();
    await find(page).close();
    await find(page).clearAll().click();
    await expect(count(page)).toHaveText('3 items');
  });

  test('an old link with include values reads as only these checked; the next change writes excludes', async ({ page, lif }) => {
    await lif.create('Todo task', { status: 'todo' });
    await lif.create('Draft task', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items?f.status=todo`);
    await expect(count(page)).toHaveText('1 of 2');
    await expect(find(page).chips()).toContainText('Status:1 of 5');

    await find(page).openField('Status');
    await expect(find(page).valueBox('todo')).toBeChecked();
    await expect(find(page).valueBox('draft')).not.toBeChecked();
    await expect(find(page).allBox()).toHaveAttribute('aria-checked', 'mixed');
    await find(page).valueBox('draft').click();
    await expect(find(page).valueBox('draft')).toBeChecked();
    await expect(count(page)).toHaveText('2 of 2');
    const params = new URL(page.url()).searchParams;
    expect(params.getAll('f.status')).toEqual([]);
    expect(params.getAll('x.status').sort()).toEqual(['completed', 'in-progress', 'scrapped']);
  });

  test('tag values come from the store; several filters show the intersection', async ({ page, lif }) => {
    await lif.create('A', { status: 'todo', tags: ['alpha'] });
    await lif.create('B', { status: 'draft', tags: ['alpha', 'beta'] });
    await lif.create('C', { status: 'draft', tags: ['gamma'] });
    await page.goto(`${lif.baseURL}/items`);

    await find(page).openField('Tags');
    await expect(find(page).valueBox('beta')).toBeVisible();
    await find(page).valueBox('gamma').click();
    await find(page).close();
    await expect(count(page)).toHaveText('2 of 3');

    await find(page).openField('Status');
    await find(page).valueBox('todo').click();
    await find(page).close();
    await expect(count(page)).toHaveText('1 of 3');
    await expect(row(page, /\bB\b/)).toBeVisible();
  });

  test('the Blocked and Blocking fields (Yes and No) go to the server as isBlocked and hasBlocking', async ({ page, lif }) => {
    const first = await lif.create('Blocker');
    await lif.create('Waits', { blockedBy: first });
    await lif.create('Free');
    await page.goto(`${lif.baseURL}/items`);

    // Blocked: unchecking No leaves the blocked items; the chip names the value.
    await find(page).openField('Blocked');
    await find(page).valueBox('No').click();
    await find(page).close();
    await expect(page.locator('[data-slot="chip"]')).toHaveText(/Blocked:\s*Yes/);
    await expect(row(page, /Waits/)).toBeVisible();
    await expect(row(page, /Blocker|Free/)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('x.blocked')).toBe('No');

    // Blocking: the chip's button gives Blocked its values back, then only the items that block another one show.
    await page.getByRole('button', { name: 'Show all Blocked' }).click();
    await find(page).openField('Blocking');
    await find(page).valueBox('No').click();
    await find(page).close();
    await expect(row(page, /Blocker/)).toBeVisible();
    await expect(row(page, /Waits|Free/)).toHaveCount(0);

    // Both set: no item is blocked and blocks another one.
    await find(page).openField('Blocked');
    await find(page).valueBox('No').click();
    await find(page).close();
    await expect(page.getByTestId('found-nothing')).toBeVisible();
  });

  test('an old blocked=1 link reads as the Blocked field set to Yes', async ({ page, lif }) => {
    const first = await lif.create('Blocker');
    await lif.create('Waits', { blockedBy: first });
    await page.goto(`${lif.baseURL}/items?blocked=1`);
    await expect(row(page, /Waits/)).toBeVisible();
    await expect(page.locator('[data-slot="chip"]')).toHaveText(/Blocked:\s*Yes/);
  });

  test('Ready shows the work that can start now, by the rule of the CLI: no blocker of its own or of an ancestor, no done ancestor, no container', async ({ page, lif }) => {
    const blocker = await lif.create('Blocker');
    await lif.create('Free');
    await lif.create('Going', { status: 'in-progress' });
    const blockedParent = await lif.create('Blocked parent', { type: 'feature', blockedBy: blocker });
    await lif.create('Child of a blocked parent', { parent: blockedParent });
    const doneParent = await lif.create('Done parent', { type: 'feature', status: 'completed' });
    await lif.create('Child of a done parent', { parent: doneParent });
    await page.goto(`${lif.baseURL}/items`);
    await page.getByTestId('filter-ready').click();
    await expect(page.getByTestId('filter-ready')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, /Blocker|Free/)).toHaveCount(2);
    await expect(row(page, /Going|Blocked parent|Child of|Done parent/)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('ready')).toBe('1');
    await page.getByTestId('filter-ready').click();
    await expect(row(page, /Child of a blocked parent/)).toBeVisible();
    expect(new URL(page.url()).searchParams.get('ready')).toBeNull();
  });

  test('Escape closes the Filter menu and the focus returns to its button', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await find(page).filterButton().click();
    await expect(page.getByRole('dialog', { name: 'Filter' })).toBeVisible();
    await find(page).close();
    await expect(find(page).filterButton()).toBeFocused();
  });

  test('a value shows how many of the rows in view have it, and each choice is named for a screen reader', async ({ page, lif }) => {
    await lif.create('One', { status: 'todo' });
    await lif.create('Two', { status: 'todo' });
    await lif.create('Three', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('3 items');

    await find(page).openField('Status');
    await expect(find(page).valueCount('Status', 'todo')).toHaveText('2');
    await expect(find(page).valueCount('Status', 'draft')).toHaveText('1');
    await expect(find(page).valueBox('todo')).toBeChecked();
    await expect(find(page).allBox()).toBeChecked();
    await find(page).close();

    // The counts follow the rows in view, whatever filter put them there.
    await (await find(page).openSearch()).fill('three');
    await expect(count(page)).toHaveText('1 of 3');
    await find(page).openField('Status');
    await expect(find(page).valueCount('Status', 'todo')).toHaveText('0');
    await expect(find(page).valueCount('Status', 'draft')).toHaveText('1');
  });

  test('a hit the server found by the body counts, though no column holds the text', async ({ page, lif }) => {
    const id = await lif.create('Plain title', { status: 'todo' });
    await lif.create('Other', { status: 'draft' });
    lif.run(['update', id, '--body-append', 'zebrafish']);
    await page.goto(`${lif.baseURL}/items`);

    await (await find(page).openSearch()).fill('zebrafish');
    await expect(row(page, /Plain title/)).toBeVisible({ timeout: 15_000 });
    await expect(count(page)).toHaveText('1 of 2');
    await find(page).openField('Status');
    await expect(find(page).valueCount('Status', 'todo')).toHaveText('1');
  });

  test('a container scope shows its items under a removable chip with its title', async ({ page, lif }) => {
    const epic = await lif.create('The epic', { type: 'epic' });
    await lif.create('Child task', { parent: epic });
    await lif.create('Stray task');
    await page.goto(`${lif.baseURL}/items`);

    await row(page, /The epic/).getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: /^Show only items in “/ }).click();
    await expect(page.getByTestId('scope')).toContainText('The epic');
    await expect(row(page, /Child task/)).toBeVisible();
    await expect(row(page, /Stray task/)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('scope')).toBe(epic);

    await page.getByRole('button', { name: 'Clear scope' }).click();
    await expect(page.getByTestId('scope')).toHaveCount(0);
    await expect(row(page, /Stray task/)).toBeVisible();
  });
});

test.describe('Ready in a store whose default status is draft', () => {
  // The section `lif:` is replaced whole, so it names the path and the prefix again.
  test.use({ lifConfigExtra: 'lif:\n  path: .lif\n  prefix: dr-\n  id_length: 4\n  default_status: draft\n  default_type: task\n' });

  // The CLI lists todo and leaves out draft, whatever the default status is; so does the page (the server runs ApplyReadyFilter).
  test('Ready shows todo and hides draft, and still hides what a blocked parent holds back', async ({ page, lif }) => {
    await lif.create('Ready one', { status: 'todo' });
    await lif.create('Still a draft');
    const blocker = await lif.create('Blocker', { status: 'todo' });
    const parent = await lif.create('Blocked parent', { type: 'feature', status: 'todo', blockedBy: blocker });
    await lif.create('Child of the blocked parent', { status: 'todo', parent });
    await page.goto(`${lif.baseURL}/items?ready=1`);
    await expect(page.getByTestId('filter-ready')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, /Ready one|Blocker/)).toHaveCount(2);
    await expect(row(page, /Still a draft|Blocked parent|Child of the blocked parent/)).toHaveCount(0);
  });
});
