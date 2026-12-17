import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Route } from '@playwright/test';
import { test, expect } from './app';

// Field edits of the open drawer: the status menu, the conflict banner, a refused write, the read-only state.

/** Answers every UpdateItem write itself. */
const refuse = (page: Page, respond: (route: Route) => Promise<void>) =>
  page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    async (route) => {
      if (route.request().method() === 'POST' && /UpdateItem/.test(route.request().postData() ?? '')) await respond(route);
      else await route.fallback();
    }
  );

/** Holds the live events of the server back until `release`: a foreign write reaches the file, the page does not see it yet. */
async function holdFeed(page: Page) {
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
    /** Resolves once a live event with the item's etag in the file has been sent to the page (and the page had two frames to take it). */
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

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.describe('status menu', () => {
  test('offers every status but the archive ones in configuration order, the current checked; a pick shows at once and is in the file', async ({ lif, app }) => {
    const id = await lif.create('Edit status', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit status')).toBeVisible();
    await app.edit.menuButton('Status').click();
    await expect(app.edit.menu('Status').getByRole('menuitemradio')).toHaveText(['in-progress', 'todo', 'draft']);
    await expect(app.edit.choice('Status', 'todo')).toHaveAttribute('aria-checked', 'true');
    await app.edit.choice('Status', 'in-progress').click();
    await expect(app.edit.menuButton('Status')).toContainText('in-progress');
    await expect.poll(metaOf(lif, id)).toContain('status: in-progress');
    await expect(app.edit.banner()).toBeHidden();
  });

  test('works by keyboard: Enter opens, arrows move, Enter picks; Escape closes the menu and keeps the drawer', async ({ page, lif, app }) => {
    const id = await lif.create('Edit keys', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit keys')).toBeVisible();
    await app.edit.menuButton('Status').focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.menu('Status')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.edit.menu('Status')).toBeHidden();
    await expect(app.items.drawer()).toBeVisible();

    await expect(app.edit.menuButton('Status')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(app.edit.menu('Status')).toBeVisible();
    await expect(app.edit.choice('Status', 'in-progress')).toBeFocused(); // a keyboard open starts on the first choice
    await page.keyboard.press('ArrowDown');
    await expect(app.edit.choice('Status', 'todo')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(app.edit.choice('Status', 'draft')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.edit.menu('Status')).toBeHidden();
    await expect.poll(metaOf(lif, id)).toContain('status: draft');
    await expect(app.items.drawer()).toBeVisible();
  });

  test('a foreign write in between shows the banner; Show differences lists both values; Keep mine writes the pending one', async ({ page, lif, app }) => {
    const id = await lif.create('Edit conflict', { status: 'todo' });
    const feed = await holdFeed(page);
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit conflict')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeEnabled();
    feed.hold();
    lif.update(id, { status: 'draft' }); // the file moves on; the page does not hear of it
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.banner()).toContainText('This item changed on disk since you opened it.');
    await expect(app.edit.banner()).toContainText('Your change is not saved yet.');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    feed.release();

    await app.edit.bannerButton('Show differences').click();
    await expect(app.edit.differences()).toHaveCount(1);
    await expect(app.edit.differences().getByTestId('difference-disk')).toHaveText('draft');
    await expect(app.edit.differences().getByTestId('difference-pending')).toHaveText('in-progress');

    await app.edit.bannerButton('Keep mine').click();
    await expect(app.edit.banner()).toBeHidden();
    await expect.poll(metaOf(lif, id)).toContain('status: in-progress');
    await expect(app.edit.menuButton('Status')).toContainText('in-progress');
    await expect(app.edit.menuButton('Status')).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('Reload drops the pending change and shows the stored value', async ({ page, lif, app }) => {
    const id = await lif.create('Edit reload', { status: 'todo' });
    const feed = await holdFeed(page);
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit reload')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeEnabled();
    feed.hold();
    lif.update(id, { status: 'draft' });
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.banner()).toBeVisible();
    feed.release();
    await app.edit.bannerButton('Reload').click();
    await expect(app.edit.banner()).toBeHidden();
    await expect(app.edit.menuButton('Status')).toContainText('draft');
    expect(metaOf(lif, id)()).toContain('status: draft');
  });

  test('another refusal shows the server message below the header and the stored value again', async ({ page, lif, app }) => {
    const id = await lif.create('Edit refused', { status: 'todo' });
    await refuse(page, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null, errors: [{ message: 'status "in-progress" is not allowed here', extensions: { code: 'VALIDATION_ERROR' } }] })
      })
    );
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit refused')).toBeVisible();
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.notice()).toContainText('status "in-progress" is not allowed here');
    await expect(app.edit.menuButton('Status')).toContainText('todo');
    expect(metaOf(lif, id)()).toContain('status: todo');
    await app.edit.notice().getByRole('button', { name: 'Dismiss' }).click();
    await expect(app.edit.notice()).toBeHidden();
  });

  test('a write answered with 403 turns the view read-only and disables the controls with the reason', async ({ page, lif, app }) => {
    const id = await lif.create('Edit forbidden', { status: 'todo' });
    await refuse(page, (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) }));
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit forbidden')).toBeVisible();
    await app.edit.pick('Status', 'in-progress');
    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('title', /refuses changes/);
    await expect(app.edit.menuButton('Status')).toContainText('todo');
    // The reason is also the description of the control and of the tag field's group, not only a tooltip.
    await expect(app.edit.menuButton('Status')).toHaveAccessibleDescription(/refuses changes/);
    await expect(app.items.drawer().getByRole('group', { name: 'Tags' })).toHaveAccessibleDescription(/refuses changes/);
    await expect(app.edit.tags()).toBeDisabled();
  });

  test('keyboard focus stays on the status button when a conflict appears and goes to the heading when it is resolved', async ({ page, lif, app }) => {
    const id = await lif.create('Edit focus', { status: 'todo' });
    const feed = await holdFeed(page);
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit focus')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeEnabled();
    feed.hold();
    lif.update(id, { status: 'draft' });
    await app.edit.menuButton('Status').focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.choice('Status', 'in-progress')).toBeFocused(); // a keyboard open starts on the first choice
    await page.keyboard.press('Enter');
    await expect(app.edit.menu('Status')).toBeHidden();
    feed.release();
    await expect(app.edit.banner()).toBeVisible();
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.edit.menuButton('Status')).toBeFocused(); // the same element, not swapped for another
    await expect(app.edit.menu('Status')).toBeHidden(); // a disabled button opens nothing
    await expect(app.edit.menuButton('Status')).toHaveAccessibleDescription(/changed on disk/);

    await feed.caughtUp(lif, id); // the watcher may report the one foreign write in two events; Keep mine on the first would conflict again
    await app.edit.bannerButton('Keep mine').focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.banner()).toBeHidden();
    await expect(app.items.drawerTitle('Edit focus')).toBeFocused();
    await expect(app.edit.menuButton('Status')).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('Reload also leaves the focus on the heading', async ({ page, lif, app }) => {
    const id = await lif.create('Edit focus reload', { status: 'todo' });
    const feed = await holdFeed(page);
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit focus reload')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeEnabled();
    feed.hold();
    lif.update(id, { status: 'draft' });
    await app.edit.pick('Status', 'in-progress');
    feed.release();
    await app.edit.bannerButton('Reload').focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.banner()).toBeHidden();
    await expect(app.items.drawerTitle('Edit focus reload')).toBeFocused();
  });
});

test.describe('type and priority menus', () => {
  test('offer the configured choices; a pick is in the file; No priority clears the priority', async ({ lif, app }) => {
    const id = await lif.create('Edit fields', { priority: 'high' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit fields')).toBeVisible();

    await app.edit.menuButton('Type').click();
    await expect(app.edit.menu('Type').getByRole('menuitemradio')).toHaveText(['milestone', 'epic', 'feature', 'bug', 'task']);
    await expect(app.edit.choice('Type', 'task')).toHaveAttribute('aria-checked', 'true');
    await app.edit.choice('Type', 'bug').click();
    await expect.poll(metaOf(lif, id)).toContain('type: bug');
    await expect(app.edit.menuButton('Type')).toContainText('bug');

    await app.edit.menuButton('Priority').click();
    await expect(app.edit.menu('Priority').getByRole('menuitemradio')).toHaveText(['critical', 'high', 'normal', 'low', 'deferred', 'No priority']);
    await expect(app.edit.choice('Priority', 'high')).toHaveAttribute('aria-checked', 'true');
    await app.edit.choice('Priority', 'No priority').click();
    await expect(app.edit.menuButton('Priority')).toContainText('No priority');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: No priority');
    // The file keeps no priority line: `lif show` reports the configured default for an item without one.
    await expect.poll(() => readFileSync(join(lif.lifPath, readdirSync(lif.lifPath).find((f) => f.startsWith(id))!), 'utf-8')).not.toMatch(/^priority:/m);

    await app.edit.pick('Priority', 'low');
    await expect.poll(metaOf(lif, id)).toContain('priority: low');
    await expect(app.edit.menuButton('Priority')).toContainText('low');
  });

  test('a refused priority shows the server message and the stored value', async ({ page, lif, app }) => {
    const id = await lif.create('Edit prio refused', { priority: 'high' });
    await refuse(page, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null, errors: [{ message: 'priority "low" is not allowed here', extensions: { code: 'VALIDATION_ERROR' } }] })
      })
    );
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Edit prio refused')).toBeVisible();
    await app.edit.pick('Priority', 'low');
    await expect(app.edit.notice()).toContainText('priority "low" is not allowed here');
    await expect(app.edit.menuButton('Priority')).toContainText('high');
    expect(metaOf(lif, id)()).toContain('priority: high');
  });
});

test.describe('title field', () => {
  const openDrawer = async (lif: { create: (title: string) => Promise<string> }, app: { goto: (path: string) => Promise<unknown>; items: { drawerTitle: (t: string) => import('@playwright/test').Locator } }, title: string) => {
    const id = await lif.create(title);
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle(title)).toBeVisible();
    return id;
  };

  test('the title button opens a field with the text selected; Enter saves the trimmed title and shows the heading again', async ({ page, lif, app }) => {
    const id = await openDrawer(lif, app, 'Title one');
    await app.edit.titleButton().click();
    await expect(app.edit.titleField()).toBeFocused();
    expect(await app.edit.titleField().evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length])).toEqual([0, 9, 9]);
    await page.keyboard.type('  Title renamed  ');
    await page.keyboard.press('Enter');
    await expect(app.edit.titleField()).toBeHidden();
    await expect(app.items.drawerTitle('Title renamed')).toBeVisible();
    await expect(app.edit.titleButton()).toBeFocused();
    await expect.poll(metaOf(lif, id)).toContain('title: Title renamed');
    await expect(app.items.drawer()).toBeVisible();
  });

  test('leaving the field saves it', async ({ page, lif, app }) => {
    const id = await openDrawer(lif, app, 'Title blur');
    await app.edit.titleButton().click();
    await page.keyboard.type('Title blurred');
    await page.keyboard.press('Tab');
    await expect(app.edit.titleField()).toBeHidden();
    await expect(app.items.drawerTitle('Title blurred')).toBeVisible();
    await expect.poll(metaOf(lif, id)).toContain('title: Title blurred');
  });

  test('an unchanged or empty title writes nothing', async ({ page, lif, app }) => {
    const id = await openDrawer(lif, app, 'Title same');
    const before = metaOf(lif, id)();
    await app.edit.titleButton().click();
    await page.keyboard.press('Enter');
    await expect(app.edit.titleField()).toBeHidden();
    await app.edit.titleButton().click();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await expect(app.edit.titleField()).toBeHidden();
    await expect(app.items.drawerTitle('Title same')).toBeVisible();
    expect(metaOf(lif, id)()).toBe(before);
  });

  test('Escape drops the typed title, keeps the drawer open and returns the focus to the button', async ({ page, lif, app }) => {
    const id = await openDrawer(lif, app, 'Title escape');
    await app.edit.titleButton().click();
    await page.keyboard.type('Never saved');
    await page.keyboard.press('Escape');
    await expect(app.edit.titleField()).toBeHidden();
    await expect(app.items.drawer()).toBeVisible();
    await expect(app.edit.titleButton()).toBeFocused();
    await expect(app.items.drawerTitle('Title escape')).toBeVisible();
    expect(metaOf(lif, id)()).toContain('title: Title escape');
    await page.keyboard.press('Escape');
    await expect(app.items.drawer()).toBeHidden();
  });

  test('a live event while typing keeps the typed text and shows the banner', async ({ page, lif, app }) => {
    const feed = await holdFeed(page);
    const id = await openDrawer(lif, app, 'Title live');
    await expect(app.edit.menuButton('Status')).toBeEnabled();
    await app.edit.titleButton().click();
    feed.hold();
    lif.update(id, { status: 'draft' });
    await page.keyboard.type('Typed meanwhile');
    feed.release();
    await expect(app.edit.banner()).toBeVisible();
    await expect(app.edit.menuButton('Status')).toContainText('draft');
    await expect(app.edit.titleField()).toHaveValue('Typed meanwhile');
    await expect(app.edit.banner()).toBeVisible();
    await app.edit.bannerButton('Keep mine').click();
    await expect.poll(metaOf(lif, id)).toContain('title: Typed meanwhile');
    await expect(app.edit.banner()).toBeHidden();
  });

  test('an item that leaves the list under a pending title says so and shows the title as text', async ({ page, lif, app }) => {
    const id = await openDrawer(lif, app, 'Title gone');
    await app.edit.titleButton().click();
    await page.keyboard.type('Lost words');
    lif.run(['delete', '-f', id]);
    await expect(app.edit.notice()).toContainText('This item left the list (deleted or archived on disk). Your change was not saved.');
    const change = app.edit.notice().getByTestId('gone-change');
    await expect(change).toContainText('Lost words');
    await expect(change).toHaveCSS('user-select', 'text');
    await app.edit.notice().getByRole('button', { name: 'Dismiss' }).click();
    await expect(app.edit.notice()).toBeHidden();
  });
});
