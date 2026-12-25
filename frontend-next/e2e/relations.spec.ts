import { test, expect } from './app';
import { metaOf } from './pages';
import type { App } from './pages';

// "Blocked by" and "Blocking" in the edit form (beans-5unw, D122): the form's one Save writes them.

const group = (app: App, name: 'Blocked by' | 'Blocking') => app.edit.form().getByRole('group', { name, exact: true });
const add = (app: App, name: 'Blocked by' | 'Blocking') => app.edit.form().getByRole('button', { name: `Add to ${name}` });
const save = (app: App) => app.edit.form().getByRole('button', { name: 'Save' });
const read = (app: App, name: 'Blocked by' | 'Blocking') => app.items.drawer().getByRole('grid', { name });

async function edit(app: App, id: string, title: string) {
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle(title)).toBeVisible();
  await app.edit.pencil().click();
  await expect(add(app, 'Blocking')).toBeEnabled();
}

async function pick(app: App, name: 'Blocked by' | 'Blocking', title: string) {
  await add(app, name).click();
  const input = app.page.getByRole('combobox', { name: `Add to ${name}` });
  await expect(input).toBeFocused();
  await input.fill(title);
  await app.page.getByRole('option', { name: new RegExp(title) }).click();
  await expect(add(app, name)).toBeFocused();
}

test.describe('link editors', () => {
  test('links added in both directions go with the one Save of the form', async ({ page, lif, app }) => {
    const id = await lif.create('Link source', { status: 'todo' });
    const blocked = await lif.create('Waits for the source', { status: 'todo' });
    const blocker = await lif.create('Comes before the source', { status: 'todo' });
    await edit(app, id, 'Link source');
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && (request.postData() ?? '').includes('mutation ')) writes.push(request.postData()!);
    });

    await pick(app, 'Blocking', 'Waits for the source');
    await pick(app, 'Blocked by', 'Comes before the source');
    // Escape closes the search only; the form and its changes stay.
    await add(app, 'Blocking').click();
    await page.keyboard.press('Escape');
    await expect(add(app, 'Blocking')).toBeFocused();
    expect(writes).toHaveLength(0);
    await save(app).click();

    await expect(read(app, 'Blocking')).toContainText('Waits for the source');
    await expect(read(app, 'Blocked by')).toContainText('Comes before the source');
    expect(writes).toHaveLength(1);
    await expect.poll(metaOf(lif, id)).toContain(blocked);
    expect(metaOf(lif, id)()).toContain(blocker);
  });

  test('removing a link the other file declares takes it from both drawers, with Undo until Save', async ({ context, lif, app }) => {
    const id = await lif.create('Removal here', { status: 'todo' });
    const other = await lif.create('Removal there', { status: 'todo' });
    lif.run(['update', other, '--blocked-by', id]);
    const second = await context.newPage();
    await second.goto(app.url(`/items?item=${other}`));
    const theirs = second.getByRole('dialog').getByRole('grid', { name: 'Blocked by' });
    await expect(theirs).toContainText('Removal here');

    await edit(app, id, 'Removal here');
    const remove = group(app, 'Blocking').getByRole('button', { name: 'Remove link to Removal there' });
    await remove.click();
    await expect(group(app, 'Blocking')).toContainText('Removed when you save.');
    await group(app, 'Blocking').getByRole('button', { name: 'Keep link to Removal there' }).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await save(app).click();

    await expect(app.items.drawer().getByText('Not blocking anything')).toBeVisible();
    await expect(second.getByRole('dialog').getByText('Not blocked by anything')).toBeVisible();
    await expect.poll(metaOf(lif, other)).not.toContain('blocked_by');
  });

  test('a cycle is refused: the message stands under the field, the change stays', async ({ lif, app }) => {
    const id = await lif.create('Cycle end', { status: 'todo' });
    const first = await lif.create('Cycle start', { status: 'todo' });
    lif.run(['update', first, '--blocking', id]);
    await edit(app, id, 'Cycle end');
    await pick(app, 'Blocking', 'Cycle start');
    await save(app).click();

    await expect(group(app, 'Blocking')).toContainText('would create cycle');
    await expect(group(app, 'Blocking').getByRole('button', { name: 'Remove link to Cycle start' })).toBeVisible();
    expect(metaOf(lif, id)()).not.toContain('blocking:');
    // Without the added link the message has no place left under the field.
    await group(app, 'Blocking').getByRole('button', { name: 'Remove link to Cycle start' }).click();
    await expect(group(app, 'Blocking')).not.toContainText('would create cycle');
  });
});
