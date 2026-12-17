import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { FindBarPage } from './pages';

const row = (page: Page, title: string | RegExp) => page.getByRole('row', { name: title });
const count = (page: Page) => find(page).count();

const find = (page: Page) => new FindBarPage(page);

test.describe('facets and filters', () => {
  test('a status value is kept (Only) or hidden (Not), and the choice shows and goes into the URL', async ({ page, lif }) => {
    await lif.create('Todo task', { status: 'todo' });
    await lif.create('Doing task', { status: 'in-progress' });
    await lif.create('Draft task', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('3 items');

    await find(page).openField('Status');
    await find(page).valueButton('Not', 'draft').click();
    await expect(find(page).valueButton('Not', 'draft')).toHaveAttribute('aria-pressed', 'true');
    // The popover makes the rows behind it inert: look at them once it is closed.
    await find(page).close();
    await expect(row(page, /Draft task/)).toHaveCount(0);
    await expect(row(page, /Todo task/)).toBeVisible();
    await expect(count(page)).toHaveText('2 of 3');
    await expect(find(page).chips()).toHaveCount(1);
    await expect(find(page).chips()).toContainText('Status:');
    await expect(find(page).chips()).toContainText('draft');
    expect(new URL(page.url()).searchParams.getAll('x.status')).toEqual(['draft']);

    // Only: a value is in one list at a time.
    await find(page).openField('Status');
    await find(page).valueButton('Only', 'draft').click();
    await expect(find(page).valueButton('Not', 'draft')).toHaveAttribute('aria-pressed', 'false');
    await find(page).close();
    await expect(row(page, /Draft task/)).toBeVisible();
    await expect(row(page, /Todo task/)).toHaveCount(0);
    await expect(count(page)).toHaveText('1 of 3');

    await find(page).clearAll().click();
    await expect(count(page)).toHaveText('3 items');
  });

  test('tag values come from the store; several filters show the intersection', async ({ page, lif }) => {
    await lif.create('A', { status: 'todo', tags: ['alpha'] });
    await lif.create('B', { status: 'draft', tags: ['alpha', 'beta'] });
    await lif.create('C', { status: 'draft', tags: ['gamma'] });
    await page.goto(`${lif.baseURL}/items`);

    await find(page).openField('Tags');
    await expect(find(page).valueButton('Only', 'beta')).toBeVisible();
    await find(page).valueButton('Only', 'alpha').click();
    await find(page).close();
    await expect(count(page)).toHaveText('2 of 3');

    await find(page).openField('Status');
    await find(page).valueButton('Only', 'draft').click();
    await find(page).close();
    await expect(count(page)).toHaveText('1 of 3');
    await expect(row(page, /\bB\b/)).toBeVisible();
  });

  test('blocked and blocking go to the server as isBlocked and hasBlocking', async ({ page, lif }) => {
    const first = await lif.create('Blocker');
    await lif.create('Waits', { blockedBy: first });
    await lif.create('Free');
    await page.goto(`${lif.baseURL}/items`);

    await page.getByTestId('filter-blocked').click();
    await expect(page.getByTestId('filter-blocked')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, /Waits/)).toBeVisible();
    await expect(row(page, /Blocker|Free/)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('blocked')).toBe('1');

    await page.getByTestId('filter-blocked').click();
    await page.getByTestId('filter-blocking').click();
    await expect(row(page, /Blocker/)).toBeVisible();
    await expect(row(page, /Waits|Free/)).toHaveCount(0);

    await page.getByTestId('filter-blocked').click();
    await expect(page.getByTestId('found-nothing')).toBeVisible();
    await expect(page.getByTestId('found-nothing').getByRole('heading', { name: 'No items found' })).toBeVisible();
    await page.getByTestId('found-nothing-clear-filters').click(); // filters alone: the one action clears them
    await expect(row(page, /Blocker/)).toBeVisible();
    await expect(row(page, /Free/)).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Only todo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Not todo' })).toBeVisible();
    await find(page).close();

    // The counts follow the rows in view, whatever filter put them there.
    await find(page).search().fill('three');
    await expect(count(page)).toHaveText('1 of 3');
    await find(page).openField('Status');
    await expect(find(page).valueCount('Status', 'todo')).toHaveText('0');
    await expect(find(page).valueCount('Status', 'draft')).toHaveText('1');
  });

  test('a value row is a checkbox; Only and Not show on the hovered row with a pointer and always on touch', async ({ page, lif }, info) => {
    await lif.create('One', { status: 'todo' });
    await lif.create('Two', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items`);
    await find(page).openField('Status');
    const opacity = (kind: 'Only' | 'Not', value: string) => find(page).valueButton(kind, value).evaluate((el) => getComputedStyle(el).opacity);
    const touch = info.project.name === 'phone';
    expect(await opacity('Not', 'draft')).toBe(touch ? '1' : '0');
    if (!touch) {
      await page.getByRole('checkbox', { name: 'draft' }).hover();
      await expect.poll(() => opacity('Not', 'draft')).toBe('1');
      expect(await opacity('Not', 'todo')).toBe('0');
    }
    await find(page).valueButton('Not', 'draft').click();
    await expect(page.getByRole('checkbox', { name: 'draft' })).not.toBeChecked();
    // A chosen Not stays at rest.
    await page.getByRole('checkbox', { name: 'todo' }).hover();
    expect(await opacity('Not', 'draft')).toBe('1');
    // The checkbox chooses the value and takes the exclusion back.
    await page.getByRole('checkbox', { name: 'draft' }).check();
    await expect(find(page).valueButton('Only', 'draft')).toHaveAttribute('aria-pressed', 'true');
    await expect(find(page).valueButton('Not', 'draft')).toHaveAttribute('aria-pressed', 'false');
  });

  test('a hit the server found by the body counts, though no column holds the text', async ({ page, lif }) => {
    const id = await lif.create('Plain title', { status: 'todo' });
    await lif.create('Other', { status: 'draft' });
    lif.run(['update', id, '--body-append', 'zebrafish']);
    await page.goto(`${lif.baseURL}/items`);

    await find(page).search().fill('zebrafish');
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
    await page.getByRole('menuitem', { name: 'Scope to this item' }).click();
    await expect(page.getByTestId('scope')).toContainText('The epic');
    await expect(row(page, /Child task/)).toBeVisible();
    await expect(row(page, /Stray task/)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('scope')).toBe(epic);

    await page.getByRole('button', { name: 'Clear scope' }).click();
    await expect(page.getByTestId('scope')).toHaveCount(0);
    await expect(row(page, /Stray task/)).toBeVisible();
  });
});
