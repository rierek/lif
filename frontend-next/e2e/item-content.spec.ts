import { test, expect } from './app';

// The drawer content: every field of an item with its relations and children, read only.

test.describe('item content', () => {
  test('a bare item shows every group, None where it has no content', async ({ app, lif }) => {
    const id = await lif.create('Bare');
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    for (const name of ['Parent', 'Children', 'Blocked by', 'Blocking', 'Extra keys', 'Description', 'Attachments']) {
      const group = details.locator('section', { has: app.page.getByRole('heading', { name: new RegExp(`^${name}`) }) });
      await expect(group, name).toContainText('None');
    }
    await expect(details.getByRole('heading', { name: 'File' })).toBeVisible();
    await expect(details.getByTestId('etag')).not.toBeEmpty();
    await expect(details.getByTestId('path')).toContainText(id);
    await expect(details.locator('time')).toHaveCount(2);
    await expect(details.getByTestId('blocked')).toHaveCount(0);
  });

  test('the body is Markdown (HTML stays text), extra keys are sorted, attachments are plain names', async ({ app, lif }) => {
    const id = await lif.create('Rich', {
      tags: ['alpha', 'beta'],
      priority: 'high',
      body: '## Notes\n\nSome **bold** text <b>raw</b> and [bad](javascript:alert(1)).',
      extra: { zeta: 'last', alpha: 'first' },
      attachments: { 'b.txt': 'b', 'a.png': 'a' }
    });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    const description = details.locator('section', { has: app.page.getByRole('heading', { name: 'Description' }) });
    await expect(description.getByRole('heading', { name: 'Notes' })).toBeVisible();
    await expect(description.locator('strong')).toHaveText('bold');
    await expect(description).toContainText('<b>raw</b>');
    await expect(description.locator('a[href^="javascript"]')).toHaveCount(0);
    await expect(details.getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['alpha', 'beta']);
    await expect(details.locator('dt.font-mono')).toHaveText(['alpha', 'zeta']);
    const attachments = details.locator('section', { has: app.page.getByRole('heading', { name: 'Attachments' }) });
    await expect(attachments.getByRole('listitem')).toHaveText(['a.png', 'b.txt']);
    await expect(attachments.locator('a')).toHaveCount(0);
    const stamp = details.locator('time').first();
    expect(Date.parse((await stamp.getAttribute('datetime'))!)).not.toBeNaN();
  });

  test('parent, ancestors and children; an ancestor sets the list scope and the drawer stays', async ({ app, lif }) => {
    const root = await lif.create('Root', { type: 'milestone' });
    const mid = await lif.create('Mid', { type: 'epic', parent: root });
    const subject = await lif.create('Subject', { type: 'feature', parent: mid });
    await lif.create('Kid two', { parent: subject, priority: 'low' });
    await lif.create('Kid one', { parent: subject, status: 'in-progress' });
    await app.goto(`/items?item=${subject}`);
    const details = app.items.details();
    const parent = details.locator('section', { has: app.page.getByRole('heading', { name: 'Parent' }) });
    await expect(parent.getByRole('link', { name: 'Mid' })).toHaveAttribute('href', new RegExp(`/items\\?item=${mid}`));
    const kids = details.getByTestId('child');
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(2)');
    await expect(kids).toHaveCount(2);
    await expect(kids.first()).toContainText(/Kid/);

    await parent.getByRole('button', { name: 'Root' }).click();
    await expect(app.page).toHaveURL(new RegExp(`scope=${root}`));
    await expect(app.page).toHaveURL(new RegExp(`item=${subject}`));
    await expect(app.items.drawerTitle('Subject')).toBeVisible();

    await parent.getByRole('link', { name: 'Mid' }).click();
    await expect(app.items.drawerTitle('Mid')).toBeVisible();
  });

  test('a long child title is cut to one line; the chips drop below it on the narrow drawer', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    const long = `A child title that is far too long for one line of the drawer ${'and goes on '.repeat(12)}to the end`;
    await lif.create(long, { parent, priority: 'high' });
    await app.goto(`/items?item=${parent}`);
    const row = app.items.details().getByTestId('child');
    await expect(row).toHaveCount(1);
    const link = row.getByRole('link');
    await expect(link).toHaveAttribute('title', long);
    const [rowBox, linkBox, chipBox] = await Promise.all([row.boundingBox(), link.boundingBox(), row.getByTestId('status').boundingBox()]);
    const em = await row.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(linkBox!.height).toBeLessThan(40); // one text line, not a wrapped block
    expect(linkBox!.width).toBeGreaterThan(em * 6); // 12ch is the least the title gets
    expect(rowBox!.height).toBeLessThan(70); // title line plus chip line
    // The narrow drawer (the edge drawer under md, under 400 px) cannot hold three chips and 12ch of title: the chips sit whole below
    // the title. The docked 28 rem column holds them on the title line. In both the chips stay inside the row.
    const narrow = (await app.items.drawer().boundingBox())!.width < 400;
    if (narrow) expect(chipBox!.y).toBeGreaterThanOrEqual(linkBox!.y + linkBox!.height - 1);
    else expect(chipBox!.y).toBeLessThan(linkBox!.y + linkBox!.height);
    expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(rowBox!.y + rowBox!.height);
    expect(chipBox!.x + chipBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);
    expect(await link.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  });

  test('an extra-key value wraps at spaces; one long token breaks inside the drawer', async ({ app, lif }) => {
    const id = await lif.create('Extras', { extra: { goal: 'leaving '.repeat(40).trim(), token: 'x'.repeat(300) } });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    const [goal, token] = [details.locator('dd', { hasText: 'leaving' }), details.locator('dd', { hasText: /^x{300}$/ })];
    await expect(goal).toHaveCount(1);
    // Every word sits on one line: no word is split across two line boxes.
    const split = await goal.evaluate((dd) => {
      const text = dd.firstChild as Text;
      return [...text.data.matchAll(/\S+/g)].filter((m) => {
        const range = document.createRange();
        range.setStart(text, m.index!);
        range.setEnd(text, m.index! + m[0].length);
        return range.getClientRects().length > 1;
      }).length;
    });
    expect(split).toBe(0);
    expect(await token.evaluate((dd) => dd.scrollWidth <= dd.clientWidth)).toBe(true);
    expect(await app.page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('a long parent and active blocker are cut, the dialog never scrolls sideways', async ({ app, lif }) => {
    const long = (what: string) => `${what} title that is far too long for one line ${'and goes on '.repeat(25)}to the end`;
    const parent = await lif.create(long('Parent'), { type: 'epic' });
    const blocker = await lif.create(long('Blocker'));
    const subject = await lif.create('Subject', { parent, blockedBy: blocker });
    await app.goto(`/items?item=${subject}`);
    const details = app.items.details();
    for (const what of ['Parent', 'Blocker']) {
      const link = details.locator(`a[title^="${what} title"]`).first();
      await expect(link).toBeVisible();
      expect(await link.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    }
    const dialog = app.page.getByRole('dialog');
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('children follow the store while the drawer is open', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    await app.goto(`/items?item=${parent}`);
    const details = app.items.details();
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(0)');
    const kid = await lif.create('Late kid', { parent });
    await expect(details.getByTestId('child')).toHaveCount(1, { timeout: 5_000 });
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(1)');
    lif.update(kid, { status: 'completed' });
    await expect(details.getByTestId('child').getByTestId('status')).toContainText('completed');
  });

  test('blocked by and blocking say where the link is written; a done blocker is marked', async ({ app, lif }) => {
    const own = await lif.create('Own blocker');
    const done = await lif.create('Done blocker', { status: 'completed' });
    const later = await lif.create('Later work');
    const subject = await lif.create('Subject', { blockedBy: own, blocking: later });
    lif.run(['update', subject, '--blocked-by', done]);
    await lif.create('Waits on subject', { blockedBy: subject });
    await lif.create('Blocks subject', { blocking: subject });
    await app.goto(`/items?item=${subject}`);
    const details = app.items.details();
    const blockedBy = details.locator('section', { has: app.page.getByRole('heading', { name: 'Blocked by' }) });
    const entry = (name: string) => blockedBy.getByTestId('relation').filter({ hasText: name });
    await expect(entry('Own blocker')).toContainText('listed here');
    await expect(entry('Blocks subject')).toContainText('listed on the other item');
    await expect(entry('Done blocker')).toHaveAttribute('data-done', 'true');
    await expect(entry('Own blocker')).toHaveAttribute('data-done', 'false');
    const blocking = details.locator('section', { has: app.page.getByRole('heading', { name: 'Blocking' }) });
    await expect(blocking.getByTestId('relation').filter({ hasText: 'Later work' })).toContainText('listed here');
    await expect(blocking.getByTestId('relation').filter({ hasText: 'Waits on subject' })).toContainText('listed on the other item');
    // The server's filters name the same items: those that block the subject, and those it blocks.
    const titles = async (filter: string) =>
      (await lif.graphql<{ items: { title: string }[] }>(`{ items(filter: { ${filter}: "${subject}" }) { title } }`)).items.map((i) => i.title);
    const listed = async (section: typeof blockedBy) => section.getByTestId('relation').locator('a').allTextContents();
    expect(await titles('blockingId')).toContain('Blocks subject');
    expect(await titles('blockedById')).toEqual(['Waits on subject']);
    expect(await listed(blockedBy)).toEqual(expect.arrayContaining(await titles('blockingId')));
    expect(await listed(blocking)).toEqual(expect.arrayContaining(await titles('blockedById')));
  });

  test('a completed blocker leaves the active blockers while another stays', async ({ app, lif }) => {
    const first = await lif.create('Blocker A');
    const second = await lif.create('Blocker B');
    const subject = await lif.create('Held', { blockedBy: first });
    lif.run(['update', subject, '--blocked-by', second]);
    await app.goto(`/items?item=${subject}`);
    const blockers = app.items.details().getByTestId('blocker');
    await expect(blockers).toHaveCount(2);
    lif.update(first, { status: 'completed' });
    await expect(blockers).toHaveCount(1, { timeout: 5_000 });
    await expect(blockers).toContainText('Blocker B');
    await expect(app.items.details().getByTestId('blocked')).toBeVisible();
  });

  test('an ancestor that gains a blocker adds it to an item that is blocked already', async ({ app, lif }) => {
    const gate = await lif.create('Gate one');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const subject = await lif.create('Held child', { parent });
    const other = await lif.create('Gate two');
    await app.goto(`/items?item=${subject}`);
    const blockers = app.items.details().getByTestId('blocker');
    await expect(blockers).toHaveCount(1);
    lif.run(['update', parent, '--blocked-by', other]);
    await expect(blockers).toHaveCount(2, { timeout: 5_000 });
    await expect(blockers.filter({ hasText: 'Gate two' })).toContainText('from a parent');
  });

  test('a deep link asks for the item once', async ({ app, lif }) => {
    const gate = await lif.create('Gate');
    const subject = await lif.create('Held', { blockedBy: gate });
    // The blocked answer comes late, as on a slow link: a view that asks before it has it would ask twice.
    await app.page.route(
      (url) => url.search.includes('operationName=BlockedIds'),
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 600));
        await route.continue();
      }
    );
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    await app.goto(`/items?item=${subject}`);
    await expect(app.items.details().getByTestId('blocker')).toHaveCount(1);
    await app.page.waitForTimeout(1_500);
    expect(asks).toHaveLength(1);
  });

  test('the drawer fills without a live connection', async ({ app, lif }) => {
    const id = await lif.create('Offline body', { body: 'Text that arrives by query.' });
    await app.page.routeWebSocket(() => true, (socket) => socket.close());
    await app.goto(`/items?item=${id}`);
    await expect(app.items.details().getByTestId('title')).toHaveText('Offline body');
    await expect(app.items.details().getByText('Text that arrives by query.')).toBeVisible();
  });

  test('an archived item shows its badges, title and file facts', async ({ app, lif }) => {
    const parent = await lif.create('Old parent', { type: 'epic' });
    const id = await lif.create('Old task', { status: 'completed', priority: 'high', tags: ['kept'], parent });
    lif.run(['archive']);
    // A running server drops an item that moves into the archive; one that starts with it serves it, as after a restart.
    await lif.stopServer();
    await lif.startServer();
    await lif.waitServed(id, 'Old task');
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByTestId('title')).toHaveText('Old task');
    await expect(details.getByText('Old parent').first()).toBeVisible();
    await app.page.waitForTimeout(1_500);
    expect(asks).toHaveLength(1);
    await expect(details.getByRole('list', { name: 'Tags' })).toContainText('kept');
    await expect(details.getByText('completed').first()).toBeVisible();
    await expect(details.locator('time').first()).toHaveAttribute('datetime', /\d{4}-/);
    await expect(details.getByTestId('path')).toContainText(id);
  });

  test('an item under a finished parent says which status it inherits, also when that happens while open', async ({ app, lif }) => {
    const parent = await lif.create('Wrapping epic', { type: 'epic' });
    const child = await lif.create('Inner task', { parent });
    await app.goto(`/items?item=${child}`);
    const implicit = app.items.details().getByTestId('implicit-status');
    await expect(implicit).toHaveCount(0);
    lif.update(parent, { status: 'completed' });
    await expect(implicit).toHaveText('completed from Wrapping epic', { timeout: 5_000 });
  });

  test('Blocked appears with the active blockers, one from a parent is labelled; it goes when the blocker completes', async ({ app, lif }) => {
    const gate = await lif.create('Gate');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const subject = await lif.create('Held child', { parent });
    const free = await lif.create('Free');
    await app.goto(`/items?item=${subject}`);
    const details = app.items.details();
    await expect(details.getByTestId('blocked')).toBeVisible();
    await expect(details.getByTestId('blocker')).toContainText('Gate');
    await expect(details.getByTestId('blocker')).toContainText('from a parent');
    lif.update(gate, { status: 'completed' });
    await expect(details.getByTestId('blocked')).toHaveCount(0, { timeout: 5_000 });
    await expect(details.getByTestId('blocker')).toHaveCount(0);
    await app.goto(`/items?item=${free}`);
    await expect(app.items.details().getByTestId('blocked')).toHaveCount(0);
  });

  test('a change on disk shows within 2 s: the body, extra keys, attachments', async ({ app, lif }) => {
    const id = await lif.create('Changing', { body: 'first body' });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details).toContainText('first body');
    const etag = await details.getByTestId('etag').textContent();
    lif.run(['update', id, '--body', 'second body', '--set', 'note=added']);
    await expect(details).toContainText('second body', { timeout: 2_000 });
    await expect(details).toContainText('added');
    await expect(details.getByTestId('etag')).not.toHaveText(etag!);
  });

  test('no mutation leaves the page while items are opened, read and closed', async ({ app, lif }) => {
    const id = await lif.create('Quiet', { body: 'text' });
    const posts: string[] = [];
    app.page.on('request', (request) => {
      if (request.method() === 'POST' && /\bmutation\b/.test(request.postData() ?? '')) posts.push(request.postData()!);
    });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.details()).toContainText('text');
    await app.page.keyboard.press('Escape');
    await expect(app.items.details()).toHaveCount(0);
    expect(posts).toEqual([]);
  });
});
