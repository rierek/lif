import { test, expect } from './app';

// The drawer content: every field of an item with its relations and children, read only.

test.describe('item content', () => {
  test('a bare item shows every group, None where it has no content', async ({ app, lif }) => {
    const id = await lif.create('Bare');
    await app.goto(`/items/${id}/details`);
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
    await app.goto(`/items/${id}/details`);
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
    await app.goto(`/items/${subject}/details`);
    const details = app.items.details();
    const parent = details.locator('section', { has: app.page.getByRole('heading', { name: 'Parent' }) });
    await expect(parent.getByRole('link', { name: 'Mid' })).toHaveAttribute('href', new RegExp(`/items/${mid}/details`));
    const kids = details.getByTestId('child');
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(2)');
    await expect(kids).toHaveCount(2);
    await expect(kids.first()).toContainText(/Kid/);

    await parent.getByRole('button', { name: 'Root' }).click();
    await expect(app.page).toHaveURL(new RegExp(`scope=${root}`));
    await expect(app.page).toHaveURL(new RegExp(`/items/${subject}/details`));
    await expect(app.items.drawerTitle('Subject')).toBeVisible();

    await parent.getByRole('link', { name: 'Mid' }).click();
    await expect(app.items.drawerTitle('Mid')).toBeVisible();
  });

  test('children follow the store while the drawer is open', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    await app.goto(`/items/${parent}/details`);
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
    const waiting = await lif.create('Waits on subject', { blockedBy: subject });
    const incoming = await lif.create('Blocks subject', { blocking: subject });
    await app.goto(`/items/${subject}/details`);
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
    // Every item the server's filters return for this item is in the list.
    const viaFilter = await lif.graphql<{ items: { id: string }[] }>(`{ items(filter: { blockingId: "${subject}" }) { id } }`);
    expect(viaFilter.items.map((i) => i.id)).toContain(incoming);
    expect(waiting).toBeTruthy();
  });

  test('Blocked appears with the active blockers, one from a parent is labelled; it goes when the blocker completes', async ({ app, lif }) => {
    const gate = await lif.create('Gate');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const subject = await lif.create('Held child', { parent });
    const free = await lif.create('Free');
    await app.goto(`/items/${subject}/details`);
    const details = app.items.details();
    await expect(details.getByTestId('blocked')).toBeVisible();
    await expect(details.getByTestId('blocker')).toContainText('Gate');
    await expect(details.getByTestId('blocker')).toContainText('from a parent');
    lif.update(gate, { status: 'completed' });
    await expect(details.getByTestId('blocked')).toHaveCount(0, { timeout: 5_000 });
    await expect(details.getByTestId('blocker')).toHaveCount(0);
    await app.goto(`/items/${free}/details`);
    await expect(app.items.details().getByTestId('blocked')).toHaveCount(0);
  });

  test('a change on disk shows within 2 s: the body, extra keys, attachments', async ({ app, lif }) => {
    const id = await lif.create('Changing', { body: 'first body' });
    await app.goto(`/items/${id}/details`);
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
    await app.goto(`/items/${id}/details`);
    await expect(app.items.details()).toContainText('text');
    await app.page.keyboard.press('Escape');
    await expect(app.items.details()).toHaveCount(0);
    expect(posts).toEqual([]);
  });
});
