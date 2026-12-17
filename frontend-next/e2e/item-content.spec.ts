import { test, expect } from './app';

// The drawer content: every field of an item with its relations and children, read only.

test.describe('item content', () => {
  test('a bare item shows one quiet line for no relations and nothing else empty', async ({ app, lif }) => {
    const id = await lif.create('Bare');
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details).toContainText('No children, not blocking, not blocked.');
    for (const name of ['Parent', 'Children', 'Blocked by', 'Blocking', 'Description', 'Attachments']) {
      await expect(details.getByRole('heading', { name: new RegExp(`^${name}`) }), name).toHaveCount(0);
    }
    await expect(details.getByText('None', { exact: true })).toHaveCount(0);
    // Properties always holds the parent, so a root item can get one.
    await expect(details.getByTestId('parent')).toContainText('No parent');
    await expect(details.getByRole('button', { name: 'Change parent' })).toBeVisible();
    await expect(details.getByRole('button', { name: 'Remove parent' })).toHaveCount(0);
    await expect(details.getByRole('heading', { name: 'File' })).toBeVisible();
    await expect(details.getByTestId('file-times')).toHaveText(/^Created .+ · Updated .+$/);
    await expect(details.getByText('Etag')).toHaveCount(0); // a hash is no fact to read
    await expect(details.getByTestId('order')).toHaveCount(0); // an empty order stays unnamed
    await expect(details.getByTestId('path')).toContainText(id);
    await expect(details.locator('time')).toHaveCount(2);
    await expect(details.getByTestId('blocked')).toHaveCount(0);
    // The id, status, type and priority are one quiet line, the id a button that copies it.
    const meta = app.page.getByTestId('item-meta');
    await expect(meta.getByRole('button', { name: new RegExp(id) })).toHaveText(id);
    await expect(meta.getByTestId('status')).toBeVisible();
    await expect(meta.getByTestId('type')).toBeVisible();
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
    await expect(app.edit.tagChip('alpha')).toBeVisible();
    await expect(app.edit.tagChip('beta')).toBeVisible();
    await expect(details.getByTestId('extra-key')).toHaveText(['alpha', 'zeta']);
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
    const parent = details.getByTestId('parent');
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

  test('a long child title takes two lines at most; ID and status name stay small beside it', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    const long = `A child title that is far too long for one line of the drawer ${'and goes on '.repeat(12)}to the end`;
    await lif.create(long, { parent, priority: 'high', status: 'in-progress' });
    await app.goto(`/items?item=${parent}`);
    const row = app.items.details().getByTestId('child');
    await expect(row).toHaveCount(1);
    const link = row.getByRole('link');
    await expect(link).toHaveAttribute('title', long);
    const dot = row.getByTestId('status');
    await expect(dot).toHaveAttribute('aria-hidden', 'true'); // the printed name beside it is the one a screen reader reads
    await expect(row.getByTestId('entry-status')).toHaveText('in-progress'); // the name stands beside the dot, in small muted type
    const [rowBox, linkBox, dotBox] = await Promise.all([row.boundingBox(), link.boundingBox(), dot.boundingBox()]);
    const line = await link.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect(linkBox!.height).toBeLessThanOrEqual(line * 2 + 1); // two lines at most
    expect(rowBox!.height).toBeLessThan(line * 2 + 16);
    expect(dotBox!.x + dotBox!.width).toBeLessThanOrEqual(linkBox!.x + 1); // the dot sits left of the title
    expect(linkBox!.width).toBeGreaterThan(80); // and the title still gets the room beside ID and status name
    expect(await link.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // cut with an ellipsis
  });

  test('a long extra value shows two lines, the button opens it in place', async ({ app, lif }) => {
    const id = await lif.create('Clamp', { extra: { summary: `Words that go on ${'and on '.repeat(40)}to the end.` } });
    await app.goto(`/items?item=${id}`);
    const value = app.items.details().getByTestId('extra');
    const text = value.locator('span');
    const line = await text.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await text.boundingBox())!.height).toBeLessThanOrEqual(line * 2 + 1);
    await value.getByRole('button', { name: 'Show more' }).click();
    expect((await text.boundingBox())!.height).toBeGreaterThan(line * 3);
    await expect(value.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('an extra-key value wraps at spaces; one long token breaks inside the drawer', async ({ app, lif }) => {
    const id = await lif.create('Extras', { extra: { goal: 'leaving '.repeat(40).trim(), token: 'x'.repeat(300) } });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    const [goal, token] = [details.getByTestId('extra').filter({ hasText: 'leaving' }), details.getByTestId('extra').filter({ hasText: 'xxxxxxxxxx' })];
    await expect(goal).toHaveCount(1);
    await goal.getByRole('button', { name: 'Show more' }).click(); // the clamp hides the rest; wrapping is read on the whole text
    // Every word sits on one line: no word is split across two line boxes.
    const split = await goal.evaluate((dd) => {
      const text = dd.querySelector('span')!.firstChild as Text;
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
      expect(await link.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // cut after two lines
    }
    const dialog = app.page.getByRole('dialog');
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('a long description is a preview with a button; the modal reads it whole and returns focus', async ({ app, lif }) => {
    const long = Array.from({ length: 60 }, (_, n) => `Line ${n + 1} of the description.`).join('\n\n');
    const id = await lif.create('Long text', { body: long });
    const short = await lif.create('Short text', { body: 'Just one line.' });
    await app.goto(`/items?item=${short}`);
    await expect(app.items.details()).toContainText('Just one line.');
    await expect(app.page.getByRole('button', { name: 'Read full description' })).toHaveCount(0);

    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details).toContainText('Line 1 of');
    const button = app.page.getByRole('button', { name: 'Read full description' });
    await expect(button).toBeVisible();
    await expect(details.getByText('Line 60 of the description.')).not.toBeInViewport(); // cut off in the preview
    await button.click();
    const modal = app.page.getByRole('dialog', { name: 'Long text: description' });
    await expect(modal.getByText('Line 60 of the description.')).toBeVisible();
    const width = await modal.getByText('Line 1 of').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(80 * 16);
    await app.page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(details).toBeVisible(); // the drawer stays
    await expect(button).toBeFocused();
  });

  test('remote media waits for a click: no request before it, the one embed after it', async ({ app, lif }) => {
    const requested: string[] = [];
    await app.page.route('http://media.example.test/**', (route) => {
      requested.push(route.request().url());
      // A 1x1 transparent PNG.
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      return route.fulfill({ contentType: 'image/png', body: png });
    });
    const id = await lif.create('Pictures', {
      body: 'Intro\n\n![first](http://media.example.test/one.png)\n\n![second](http://media.example.test/two.png)\n\n[a file](http://media.example.test/doc.pdf)'
    });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    const placeholders = details.getByRole('link', { name: 'Load image from media.example.test' });
    await expect(placeholders).toHaveCount(2);
    await expect(details.locator('img')).toHaveCount(0);
    await app.page.waitForLoadState('networkidle');
    expect(requested).toEqual([]);
    await placeholders.first().click();
    await expect(details.locator('img')).toHaveCount(1);
    await expect(placeholders).toHaveCount(1); // the other stays a placeholder
    await expect.poll(() => requested).toEqual(['http://media.example.test/one.png']);
  });

  test('wide: main column beside a side column; the description shows whole, no button', async ({ app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'a phone sheet is never wide');
    const long = Array.from({ length: 60 }, (_, n) => `Line ${n + 1} of the description.`).join('\n\n');
    const parent = await lif.create('Holder', { type: 'milestone' });
    const id = await lif.create('Wide', { type: 'epic', body: long, parent, extra: { goal: 'a goal' } });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByText('Line 1 of')).toBeVisible();
    await app.page.addStyleTag({ content: '[role=dialog]{width:70rem!important;max-width:none!important}' }); // a wide drawer
    await expect(details.getByText('Line 60 of the description.')).toBeVisible();
    await expect(app.page.getByRole('button', { name: 'Read full description' })).toHaveCount(0);
    const [main, side] = await Promise.all([
      details.getByRole('heading', { name: /^Children/ }).boundingBox(),
      details.getByRole('heading', { name: 'Properties' }).boundingBox()
    ]);
    expect(side!.x).toBeGreaterThan(main!.x + 300); // the side column sits right of the main column
    expect(side!.y).toBeLessThan(main!.y + 40); // and starts at the top with it
    const file = await details.getByRole('heading', { name: 'File' }).boundingBox();
    expect(Math.abs(file!.x - side!.x)).toBeLessThan(2); // the file block is in the side column too
    expect(file!.y).toBeGreaterThan(side!.y + 40);
    const labels = await details.locator('dt').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(new Set(labels).size).toBe(1); // one label width in Properties and File
  });

  test('wide: the main items stay in column 1, the properties and the file in column 2', async ({ app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'a phone sheet is never wide');
    const blocker = await lif.create('Blocker', { type: 'task' });
    const id = await lif.create('Bare', { type: 'epic', body: 'A short description.', blockedBy: blocker });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByText('A short description.')).toBeVisible();
    await app.page.addStyleTag({ content: '[role=dialog]{width:70rem!important;max-width:none!important}' });
    await expect(details.getByRole('heading', { name: 'Properties' })).toBeVisible();
    const x = async (name: string | RegExp) => (await details.getByRole('heading', { name }).boundingBox())!.x;
    const [children, blockedBy, description, file] = await Promise.all([x(/^Children/), x('Blocked by'), x('Description'), x('File')]);
    expect(Math.abs(blockedBy - children)).toBeLessThan(2);
    expect(Math.abs(description - children)).toBeLessThan(2);
    expect(file).toBeGreaterThan(children + 300); // the properties and the file sit in the side column
    // the file spans the main rows, so Children starts right under State, not under File's height
    const y = async (name: string | RegExp) => (await details.getByRole('heading', { name }).boundingBox())!.y;
    // the stretched State box would hide a gap, so measure from its last row
    const last = (await details.getByTestId('blocker').last().boundingBox())!;
    expect(await y(/^Children/)).toBeLessThan(last.y + last.height + 40);
  });

  test('wide, archived item without properties: the main items stay in column 1, the file alone in column 2', async ({ app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'a phone sheet is never wide');
    const blocker = await lif.create('Blocker', { type: 'task' });
    const id = await lif.create('Old bare', { status: 'completed', body: 'A short description.', blockedBy: blocker });
    lif.run(['archive']);
    // A running server drops an item that moves into the archive; one that starts with it serves it, as after a restart.
    await lif.stopServer();
    await lif.startServer();
    await lif.waitServed(id, 'Old bare');
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByText('A short description.')).toBeVisible();
    await app.page.addStyleTag({ content: '[role=dialog]{width:70rem!important;max-width:none!important}' });
    await expect(details.getByRole('heading', { name: 'Properties' })).toHaveCount(0);
    const x = async (name: string | RegExp) => (await details.getByRole('heading', { name }).boundingBox())!.x;
    const [blockedBy, description, file] = await Promise.all([x('Blocked by'), x('Description'), x('File')]);
    expect(Math.abs(description - blockedBy)).toBeLessThan(2);
    expect(file).toBeGreaterThan(blockedBy + 300); // only the file sits in the side column
  });

  test('narrow: the DOM and Tab order is the visual order, top to bottom', async ({ app, lif }) => {
    const long = Array.from({ length: 40 }, (_, n) => `Line ${n + 1} of the description.`).join('\n\n');
    const parent = await lif.create('Holder', { type: 'milestone' });
    const blocker = await lif.create('Open blocker');
    const id = await lif.create('Order', { type: 'epic', body: long, parent, blockedBy: blocker, tags: ['one'], extra: { goal: `${'long words '.repeat(15)}end` } });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByRole('button', { name: 'Read full description' })).toBeVisible();
    // The tag chips and the field of the tag picker take part: a chip's remove button and the input have no text of their own.
    const focusable = details.locator('a[href], button, input:not([aria-hidden="true"], [type="hidden"])');
    const names: string[] = await focusable.evaluateAll((els) =>
      els.map((el) => (el.textContent ?? '').trim() || el.getAttribute('aria-label') || (el.tagName === 'INPUT' ? 'Tags' : ''))
    );
    expect(names).toEqual(['Open blocker', 'Holder', 'Change parent', 'Remove parent', 'Remove one', 'Tags', 'Show more', 'Kid', 'Open blocker', 'Read full description']);
    const ys = await focusable.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    ys.forEach((y, n) => expect(y, names[n]).toBeGreaterThanOrEqual((ys[n - 1] ?? 0) - 8)); // what Tab reaches next is what lies below (a chip and its field share a row)
    // The real Tab key walks the same line.
    await focusable.first().focus();
    // The chips are walked with the arrow keys, so Tab passes their remove buttons (not `Remove parent`).
    for (const expected of names.slice(1).filter((name) => !name.startsWith('Remove ') || name === 'Remove parent')) {
      await app.page.keyboard.press('Tab');
      const focused = await app.page.evaluate(() => {
        const el = document.activeElement;
        return (el?.textContent ?? '').trim() || el?.getAttribute('aria-label') || (el?.tagName === 'INPUT' ? 'Tags' : '');
      });
      expect(focused).toBe(expected);
    }
  });

  test('only the empty relation groups are named; a child shows ID and status name beside the dot', async ({ app, lif }) => {
    const holder = await lif.create('Holder', { type: 'milestone' });
    const id = await lif.create('Some', { type: 'epic', parent: holder });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByTestId('no-relations')).toHaveText('Not blocking, not blocked.');
    const kid = details.getByTestId('child');
    await expect(kid.getByTestId('status-glyph')).toHaveCount(0);
    await expect(kid.getByTestId('entry-id')).toHaveText(/^\S+-\S+$/);
    await expect(kid.getByTestId('entry-status')).toHaveText(/\S/); // the name, not colour alone
    await expect(kid.locator('a')).toHaveCSS('font-size', '14px');
  });

  test('children follow the store while the drawer is open', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    await app.goto(`/items?item=${parent}`);
    const details = app.items.details();
    await expect(details).toContainText('No children, not blocking, not blocked.');
    const kid = await lif.create('Late kid', { parent });
    await expect(details.getByTestId('child')).toHaveCount(1, { timeout: 5_000 });
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(1)');
    lif.update(kid, { status: 'completed' });
    await expect(details.getByTestId('child').getByTestId('entry-status')).toHaveText('completed');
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
    // Listed on the other item: a small icon with its tooltip; written here: none.
    await expect(entry('Own blocker').getByTestId('listed-other')).toHaveCount(0);
    await expect(entry('Blocks subject').getByTestId('listed-other')).toHaveAccessibleName('Listed on the other item');
    await expect(entry('Done blocker')).toHaveAttribute('data-done', 'true');
    // Each group heading counts its entries; an entry reads ID, title, status name at the size of a property value.
    await expect(details.getByRole('heading', { name: /^Blocked by/ })).toContainText('(3)');
    await expect(details.getByRole('heading', { name: /^Blocking/ })).toContainText('(2)');
    await expect(entry('Done blocker').getByTestId('entry-status')).toHaveText('completed');
    await expect(entry('Done blocker').getByTestId('entry-id')).toHaveText(done);
    await expect(entry('Done blocker').locator('a')).toHaveCSS('font-size', '14px');
    await expect(entry('Own blocker')).toHaveAttribute('data-done', 'false');
    const blocking = details.locator('section', { has: app.page.getByRole('heading', { name: 'Blocking' }) });
    await expect(blocking.getByTestId('relation').filter({ hasText: 'Later work' }).getByTestId('listed-other')).toHaveCount(0);
    await expect(blocking.getByTestId('relation').filter({ hasText: 'Waits on subject' }).getByTestId('listed-other')).toHaveCount(1);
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

  test('one stored change reaches the open drawer as one new ask', async ({ app, lif }) => {
    const gate = await lif.create('Gate');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const child = await lif.create('Inner task', { parent });
    await app.goto(`/items?item=${child}`);
    const blockers = app.items.details().getByTestId('blocker');
    await expect(blockers).toHaveCount(1);
    await app.page.waitForTimeout(1_000); // the opening asks have settled
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    lif.update(gate, { status: 'completed' });
    await expect(blockers).toHaveCount(0, { timeout: 5_000 });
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

  test('the file facts are one muted line and the path; Order appears once the item has one', async ({ app, lif }) => {
    const id = await lif.create('Placed');
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByTestId('order')).toHaveCount(0);
    lif.run(['order', id, '--first']);
    await expect(details.getByTestId('order')).not.toBeEmpty({ timeout: 5_000 });
    await expect(details.getByTestId('file-times')).toContainText('Order');
    await expect(details.getByTestId('path')).toContainText(id);
  });

  test('a change on disk shows within 2 s: the body, extra keys, attachments', async ({ app, lif }) => {
    const id = await lif.create('Changing', { body: 'first body' });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details).toContainText('first body');
    lif.run(['update', id, '--body', 'second body', '--set', 'note=added']);
    await expect(details).toContainText('second body', { timeout: 2_000 });
    await expect(details).toContainText('added');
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
