import { test, expect } from './app';

// Blocked by / Blocking links of the checked rows: add and remove (desk only).

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

test.describe('bulk links', () => {
  test('Add blocked by links the rows that have no link with X, whichever file declares the others', async ({ page, lif, app }) => {
    const b = await lif.create('Lk B');
    const c = await lif.create('Lk C');
    const x = await lif.create('Lk Target X', { blocking: c });
    const bLinked = await lif.create('Lk B linked', { blockedBy: x });
    const a = await lif.create('Lk A');
    await app.goto('/items');
    for (const title of ['Lk A', 'Lk B', 'Lk C', 'Lk B linked']) await app.bulk.box(title).check();
    await app.bulk.action('Blocked by').click();
    await app.bulk.linkPicker('Blocked by').getByRole('combobox', { name: 'Add blocked by' }).fill('Target X');
    await page.getByRole('option', { name: /Lk Target X/ }).click();
    // C is linked on X's file and "B linked" on its own file: only A and B change.
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).toContain(`- ${x}`);
    await expect.poll(metaOf(lif, b)).toContain(`- ${x}`);
    expect(metaOf(lif, bLinked)()).toContain(x);
  });

  test('Add blocking links the checked rows as blockers of X and never links X to itself', async ({ page, lif, app }) => {
    const x = await lif.create('Lb Target X');
    const a = await lif.create('Lb A');
    await app.goto('/items');
    await app.bulk.box('Lb A').check();
    await app.bulk.box('Lb Target X').check();
    await app.bulk.action('Blocking').click();
    await app.bulk.linkPicker('Blocking').getByRole('combobox', { name: 'Add blocking' }).fill('Lb Target X');
    await page.getByRole('option', { name: /Lb Target X/ }).click();
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, a)).toContain(`- ${x}`);
    expect(metaOf(lif, x)()).not.toContain('blocking');
  });

  test('Remove blocked by lists the items linked to the checked rows and removes the link on both sides', async ({ page, lif, app }) => {
    const c = await lif.create('Lr C');
    const x = await lif.create('Lr X', { blocking: c });
    const a = await lif.create('Lr A', { blockedBy: x });
    await lif.create('Lr Other');
    await app.goto('/items');
    await app.bulk.box('Lr A').check();
    await app.bulk.box('Lr C').check();
    await app.bulk.action('Blocked by').click();
    const remove = app.bulk.linkPicker('Blocked by').getByRole('combobox', { name: 'Remove blocked by' });
    await remove.click();
    await expect(page.getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('option', { name: /Lr X/ })).toContainText('changes 2 · already 0');
    await page.getByRole('option', { name: /Lr X/ }).click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).not.toContain(x);
    await expect.poll(metaOf(lif, x)).not.toContain(c);
    expect(metaOf(lif, c)()).not.toContain(x);
  });

  test('a pair linked the other way round gets no second link: nothing to change', async ({ page, lif, app }) => {
    const a = await lif.create('Lo A');
    const b = await lif.create('Lo B', { blockedBy: a });
    await app.goto('/items');
    await app.bulk.box('Lo A').check();
    await app.bulk.action('Blocked by').click();
    await app.bulk.linkPicker('Blocked by').getByRole('combobox', { name: 'Add blocked by' }).fill('Lo B');
    await page.getByRole('option', { name: /Lo B/ }).click();
    await expect(app.bulk.done()).toHaveText('Nothing to change');
    expect(metaOf(lif, a)()).not.toContain(b);
  });

  test('a link that would close a cycle is refused with the server message and nothing is written', async ({ page, lif, app }) => {
    const a = await lif.create('Lc A');
    const b = await lif.create('Lc B', { blockedBy: a });
    const c = await lif.create('Lc C', { blockedBy: b });
    await app.goto('/items');
    await app.bulk.box('Lc A').check();
    await app.bulk.action('Blocked by').click();
    await app.bulk.linkPicker('Blocked by').getByRole('combobox', { name: 'Add blocked by' }).fill('Lc C');
    await page.getByRole('option', { name: /Lc C/ }).click();
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    await expect(app.bulk.failures()).toContainText(/cycle/i);
    await expect(app.bulk.failures()).toContainText(c);
    expect(metaOf(lif, a)()).not.toContain(c);
  });

  test('the picker works by keyboard alone', async ({ page, lif, app }) => {
    const x = await lif.create('Lw Zebra blocker');
    const a = await lif.create('Lw A');
    await app.goto('/items');
    await app.bulk.box('Lw A').check();
    await app.bulk.action('Blocked by').focus();
    await page.keyboard.press('Enter');
    await expect(app.bulk.linkPicker('Blocked by').getByRole('combobox', { name: 'Add blocked by' })).toBeFocused();
    await page.keyboard.type('zebra blocker');
    await expect(page.getByRole('option', { name: /Lw Zebra blocker/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, a)).toContain(x);
  });
});
