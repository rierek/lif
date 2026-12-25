import { readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures';

// Another process archives on a running server: the item stays loaded, so it can be read, changed back and moved back
// without a restart, and the Waves board of its parent does not change.
test('an archived item stays loaded: the list drops it, the board keeps it, Undo and unarchive work', async ({ page, lif }) => {
  const root = await lif.create('Archive root', { type: 'epic' });
  const done = await lif.create('Archive done', { parent: root, status: 'completed' });
  await lif.create('Archive open', { parent: root });

  const board = () => lif.graphql(`{ waves(id: "${root}") { nodes { item { id } column row critical } edges { from to hidden } } }`);
  const item = async () => (await lif.graphql<{ item: { path: string; status: string } | null }>(`{ item(id: "${done}") { path status } }`)).item;
  const ids = async (filter: string) => (await lif.graphql<{ itemIds: string[] }>(`{ itemIds(filter: ${filter}) }`)).itemIds;
  const before = await board();

  await page.goto(`${lif.baseURL}/items`);
  const row = page.locator('tbody tr', { hasText: 'Archive done' });
  await expect(row).toBeVisible();

  lif.run(['archive']); // creates archive/, which the server does not watch yet
  await expect(row).toBeHidden();
  await expect(page.locator('tbody tr', { hasText: 'Archive open' })).toBeVisible();
  await expect.poll(item).toMatchObject({ path: expect.stringMatching(/^archive\//), status: 'completed' });
  expect(await ids('{}')).toContain(done);
  expect(await ids('{ excludeArchived: true }')).not.toContain(done);
  expect(await board()).toEqual(before);

  // Undo of the completion: a write to the archived item, which stays where it is.
  await lif.graphql(`mutation { updateItem(id: "${done}", input: { status: "todo" }) { id } }`);
  expect(await item()).toMatchObject({ path: expect.stringMatching(/^archive\//), status: 'todo' });

  // There is no unarchive command: the file is moved back by hand.
  const file = readdirSync(join(lif.lifPath, 'archive')).find((name) => name.startsWith(done))!;
  renameSync(join(lif.lifPath, 'archive', file), join(lif.lifPath, file));
  await expect(row).toBeVisible();
  expect(await item()).toEqual({ path: file, status: 'todo' });

  // The server's own archive keeps it loaded too.
  await lif.graphql(`mutation { updateItem(id: "${done}", input: { status: "completed" }) { id } }`);
  await lif.graphql(`mutation { archiveItem(id: "${done}") }`);
  await expect(row).toBeHidden();
  await new Promise((resolve) => setTimeout(resolve, 500)); // past the watcher's debounce
  expect(await item()).toMatchObject({ path: `archive/${file}`, status: 'completed' });
});
