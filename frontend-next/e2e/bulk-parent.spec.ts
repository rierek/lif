import { test, expect } from './app';
import { answerBatchOnce } from './bulk';

// The parent of the checked rows: set, clear and create (desk only).

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

test.describe('bulk parent', () => {
  test('finds a parent by part of its title and by its short ID, and moves the rows that have another one', async ({ page, lif, app }) => {
    const alpha = await lif.create('Alpha group epic', { type: 'epic' });
    const beta = await lif.create('Beta group epic', { type: 'epic' });
    await lif.create('Group task', { type: 'task' });
    const a = await lif.create('Pb A', { type: 'task' });
    const b = await lif.create('Pb B', { type: 'task', parent: alpha });
    await app.goto('/items');
    await app.bulk.box('Pb A').check();
    await app.bulk.box('Pb B').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('group');
    const options = page.getByRole('option');
    await expect(options.filter({ hasText: 'Alpha group epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Beta group epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Group task' })).toHaveCount(0);
    await app.bulk.parentField().fill(alpha.slice(-4));
    await expect(options.filter({ hasText: 'Beta group epic' })).toHaveCount(0);
    await options.filter({ hasText: 'Alpha group epic' }).click();
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, a)).toContain(`parent: ${alpha}`);
    expect(metaOf(lif, b)()).toContain(`parent: ${alpha}`);
    expect(beta).toBeTruthy();
    await expect(app.bulk.count()).toHaveText('2 selected');
  });

  test('works by keyboard alone: open with Enter, type, Enter picks the first match', async ({ page, lif, app }) => {
    const epic = await lif.create('Zebra keyboard epic', { type: 'epic' });
    const a = await lif.create('Pk A', { type: 'task' });
    await app.goto('/items');
    await app.bulk.box('Pk A').check();
    await app.bulk.action('Parent').focus();
    await page.keyboard.press('Enter');
    await expect(app.bulk.parentField()).toBeFocused();
    await page.keyboard.type('zebra keyboard');
    // The list is the answer for the typed text once no other item is left (the create row is always there).
    await expect(page.getByRole('option').filter({ hasNotText: /Zebra keyboard|Create/ })).toHaveCount(0);
    await expect(page.getByRole('option', { name: /Zebra keyboard epic/ })).toBeVisible();
    // The first option is highlighted as the list narrows; Enter picks it.
    await page.keyboard.press('Enter');
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, a)).toContain(`parent: ${epic}`);
    await expect(app.bulk.parentPicker()).toBeHidden();
  });

  test('Clear parent removes the parent of the rows that have one', async ({ lif, app }) => {
    const epic = await lif.create('Clear epic', { type: 'epic' });
    const a = await lif.create('Pc A', { type: 'task', parent: epic });
    const b = await lif.create('Pc B', { type: 'task', parent: epic });
    const c = await lif.create('Pc C', { type: 'task' });
    await app.goto('/items');
    for (const title of ['Pc A', 'Pc B', 'Pc C']) await app.bulk.box(title).check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentPicker().getByRole('button', { name: 'Clear parent' }).click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).not.toContain('parent:');
    await expect.poll(metaOf(lif, b)).not.toContain('parent:');
    expect(metaOf(lif, c)()).not.toContain('parent:');
  });

  test('says what it leaves out, and offers no create row, when no item may hold every checked one', async ({ lif, app }) => {
    const epic = await lif.create('Top epic', { type: 'epic' });
    await lif.create('Lone task', { type: 'task' });
    await app.goto('/items');
    await app.bulk.box('Top epic').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Brand');
    await expect(app.bulk.parentScope()).toContainText('Shows: nothing');
    await expect(app.bulk.parentScope()).toContainText('Not shown: 2 items');
    await expect(app.page.getByRole('option', { name: /Create/ })).toHaveCount(0);
    // An open list hides the rest of the popup from the role tree, so the button is found by its text.
    await expect(app.bulk.parentPicker().getByText('Clear parent')).toBeVisible();
    expect(epic).toBeTruthy();
  });

  test('creates a parent from the typed title as the first eligible type and moves the rows under it', async ({ lif, app }) => {
    const a = await lif.create('Pn A', { type: 'task' });
    const b = await lif.create('Pn B', { type: 'task' });
    await lif.create('Existing epic', { type: 'epic' });
    await app.goto('/items');
    await app.bulk.box('Pn A').check();
    await app.bulk.box('Pn B').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Brand new parent');
    const create = app.page.getByRole('option', { name: /^Create “Brand new parent” as epic$/ });
    await expect(create).toBeVisible();
    await create.click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect(app.bulk.created()).toContainText('Brand new parent');
    const parent = lif.run(['list', '--search', 'Brand new parent', '--json']);
    const id = (JSON.parse(parent) as { id: string; type: string }[])[0]!;
    expect(id.type).toBe('epic');
    await expect.poll(metaOf(lif, a)).toContain(`parent: ${id.id}`);
    await expect.poll(metaOf(lif, b)).toContain(`parent: ${id.id}`);
  });

  test('a refused move after the creation shows the message and says the new item exists', async ({ page, lif, app }) => {
    const a = await lif.create('Pr A', { type: 'task' });
    await lif.create('Pr B', { type: 'task' });
    await lif.create('Some epic', { type: 'epic' });
    await answerBatchOnce(page, { code: 'VALIDATION_ERROR', failures: [{ id: a, code: 'VALIDATION_ERROR', message: 'parent not allowed' }] }, 'refused');
    await app.goto('/items');
    await app.bulk.box('Pr A').check();
    await app.bulk.box('Pr B').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Orphan epic');
    await app.page.getByRole('option', { name: /^Create “Orphan epic”/ }).click();
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    await expect(app.bulk.failures()).toContainText('parent not allowed');
    await expect(app.bulk.created()).toContainText('The new item');
    await expect(app.bulk.created()).toContainText('Orphan epic');
    await expect.poll(() => lif.run(['list', '--search', 'Orphan epic', '--json'])).toContain('Orphan epic');
  });
});
