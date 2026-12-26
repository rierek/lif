import { test, expect } from './app';

// The drawer content: every field of an item with its relations and children, read only.

test.describe('item content', () => {
  test('a bare item says None for the description and shows one quiet line for no relations', async ({ app, lif }) => {
    const id = await lif.create('Bare');
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details).toContainText('Not blocking anything');
    for (const name of ['Parent', 'Children', 'Attachments']) {
      await expect(details.getByRole('heading', { name: new RegExp(`^${name}`) }), name).toHaveCount(0);
    }
    // An empty description does not hide: it reads None, like the empty Blocked by and Blocking.
    const description = details.locator('section', { has: app.page.getByRole('heading', { name: 'Description' }) });
    await expect(description.getByTestId('no-description')).toHaveText('None');
    await expect(details.getByRole('heading', { name: 'File' })).toBeVisible();
    // The File section is two lines (beans-qknl): "Created … · Updated …" and the path. No Etag; no Order while the item has none.
    const file = details.locator('section', { has: app.page.getByRole('heading', { name: 'File' }) });
    await expect(file.getByTestId('file-times')).toHaveText(/^Created \d{4}-\d{2}-\d{2} \d{2}:\d{2} · Updated \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    await expect(file).not.toContainText(/etag|order/i);
    await expect(file.locator('dt, dd')).toHaveCount(0);
    await expect(details.getByTestId('path')).toContainText(id);
    // The File section shows the exact local date and time; the relative wording is the tooltip.
    await expect(details.locator('time')).toHaveCount(2);
    for (const time of await details.locator('time').all()) {
      await expect(time).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
      await expect(time).toHaveAttribute('title', /\w/);
    }
    await expect(app.items.drawer().getByTestId('blocked')).toHaveCount(0);
    // Type, priority and the ID (a button that copies it) are the line above the title; the status menu is under it.
    const meta = app.page.getByTestId('item-meta');
    await expect(meta.getByRole('button', { name: new RegExp(id) })).toHaveText(id);
    await expect(app.items.drawer().getByTestId('status').first()).toBeVisible();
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
    await expect(app.page.getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['alpha', 'beta']);
    await expect(details.getByTestId('extra-key')).toHaveText(['alpha', 'zeta']);
    const attachments = details.locator('section', { has: app.page.getByRole('heading', { name: 'Attachments' }) });
    await expect(attachments.getByRole('listitem')).toHaveText(['a.png', 'b.txt']);
    await expect(attachments.locator('a')).toHaveCount(0);
    const stamp = details.locator('time').first();
    expect(Date.parse((await stamp.getAttribute('datetime'))!)).not.toBeNaN();
  });

  test('body headings nest below the heading of the drawer and of the dialog, without a skipped level', async ({ app, lif }) => {
    const long = Array.from({ length: 40 }, (_, n) => `Line ${n}`).join('\n\n');
    const id = await lif.create('Outline', { body: `## One\n\n### Two\n\n# Three\n\n${long}` });
    await app.goto(`/items?item=${id}`);
    const headings = app.items.details().locator('section', { has: app.page.getByRole('heading', { name: 'Description' }) }).locator('[data-level]');
    const tags = (list: typeof headings) => list.evaluateAll((all) => all.map((h) => h.tagName));
    await expect.poll(() => tags(headings)).toEqual(['H4', 'H5', 'H4']);
    await app.page.getByRole('button', { name: 'Read full description' }).click();
    await expect.poll(() => tags(app.page.getByRole('dialog', { name: 'Outline: description' }).locator('[data-level]'))).toEqual(['H3', 'H4', 'H3']);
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
    const kids = details.getByRole('grid', { name: 'Children' }).getByRole('row');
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

  test('the parent link opens the parent in the drawer', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    const child = await lif.create('Held', { type: 'task', parent });
    await app.goto(`/items?item=${child}`);
    const link = app.items.details().getByTestId('parent').getByRole('link', { name: 'Holder' });
    // A link looks like one: underlined at rest.
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await link.click();
    await expect(app.page).toHaveURL(new RegExp(`item=${parent}`));
    await expect(app.items.drawerTitle('Holder')).toBeVisible();
    await expect(app.items.details().getByRole('heading', { name: /^Children/ })).toContainText('(1)');
  });

  test('a long child title is cut on its row; status is the glyph, the title gets the room', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    const long = `A child title that is far too long for one line of the drawer ${'and goes on '.repeat(12)}to the end`;
    await lif.create(long, { parent, priority: 'high', status: 'in-progress' });
    await app.goto(`/items?item=${parent}`);
    const row = app.items.details().getByRole('grid', { name: 'Children' }).getByRole('row');
    await expect(row).toHaveCount(1);
    const link = row.locator(`[title="${long}"]`);
    const dot = row.getByTestId('status');
    await expect(dot).toHaveAccessibleName('in-progress');
    const [rowBox, linkBox] = await Promise.all([row.boundingBox(), link.boundingBox()]);
    expect(linkBox!.height).toBeLessThan(rowBox!.height + 1); // one line
    expect(linkBox!.width).toBeGreaterThan(rowBox!.width * 0.4); // and the title gets the room
    expect(await link.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true); // cut with an ellipsis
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
    // The parent is a link, cut after two lines.
    const link = details.locator('a[title^="Parent title"]').first();
    await expect(link).toBeVisible();
    expect(await link.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    // The blocker is a row of the Blocked by list: one line, cut with an ellipsis, and the whole row opens it.
    const row = details.getByRole('grid', { name: 'Blocked by' }).getByRole('row');
    await expect(row).toHaveCount(1);
    const title = row.locator('[title^="Blocker title"]');
    await expect(title).toBeVisible();
    expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const dialog = app.page.getByRole('dialog');
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await row.click();
    await expect(app.page).toHaveURL(new RegExp(`item=${blocker}`));
    await expect(app.page.getByRole('heading', { name: /^Blocker title/ })).toBeVisible();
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

  test('a short description that ends with the button of remote media is not cut', async ({ app, lif }) => {
    const id = await lif.create('Ends with a picture', { body: 'The answer is here.\n\n![shot](http://media.example.test/a.png)' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.details().getByRole('button', { name: 'Load image from media.example.test' })).toBeVisible();
    await expect(app.items.details().getByRole('button', { name: 'Read full description' })).toHaveCount(0);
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
    const placeholders = details.getByRole('button', { name: 'Load image from media.example.test' });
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
    // A parent gives the properties an entry: the status of a live item is the drawer head's menu.
    const holder = await lif.create('Holder', { type: 'milestone' });
    const id = await lif.create('Bare', { type: 'epic', body: 'A short description.', blockedBy: blocker, parent: holder });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByText('A short description.')).toBeVisible();
    await app.page.addStyleTag({ content: '[role=dialog]{width:70rem!important;max-width:none!important}' });
    const x = async (name: string | RegExp) => (await details.getByRole('heading', { name }).boundingBox())!.x;
    const [children, blockedBy, description, file, properties] = await Promise.all([x(/^Children/), x('Blocked by'), x('Description'), x('File'), x('Properties')]);
    expect(Math.abs(blockedBy - children)).toBeLessThan(2);
    expect(Math.abs(description - children)).toBeLessThan(2);
    expect(file).toBeGreaterThan(children + 300); // only the properties and the file sit in the side column
    expect(Math.abs(properties - file)).toBeLessThan(2);
    // the file spans the main rows, so Description starts right under the dependencies, not under File's height
    const y = async (name: string | RegExp) => (await details.getByRole('heading', { name }).boundingBox())!.y;
    const last = (await details.getByTestId('no-relations').last().boundingBox())!;
    expect(await y('Description')).toBeLessThan(last.y + last.height + 80);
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
    // Tab stops: links, buttons and the item rows (role=row, the tab stop of their grid). The title link of a row is no stop: the row is.
    const focusable = details.locator('a[href]:not([tabindex="-1"]), button, [role=row][tabindex="0"]');
    const names = await focusable.evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim() || el.getAttribute('aria-label') || ''));
    const stops = [/^Holder$/, /^Show more$/, /Kid/, /^Actions for Kid$/, /Open blocker/, /^Read full description$/];
    expect(names).toHaveLength(stops.length);
    stops.forEach((stop, n) => expect(names[n]).toMatch(stop));
    const ys = await focusable.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    expect(ys).toEqual([...ys].sort((x, y) => x - y)); // what Tab reaches next is what lies below
    // The real Tab key walks the same line, and Enter on a row opens its item.
    await focusable.first().focus();
    for (const stop of stops.slice(1)) {
      await app.page.keyboard.press('Tab');
      expect(await app.page.evaluate(() => (document.activeElement?.textContent ?? '').trim() || document.activeElement?.getAttribute('aria-label'))).toMatch(stop);
    }
    await focusable.nth(4).focus();
    await app.page.keyboard.press('Enter');
    await expect(app.page).toHaveURL(new RegExp(`item=${blocker}`));
  });

  test('an empty dependency group says so in a muted line; a related status shows as a shape', async ({ app, lif }) => {
    const holder = await lif.create('Holder', { type: 'milestone' });
    const id = await lif.create('Some', { type: 'epic', parent: holder });
    await lif.create('Kid', { parent: id });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    await expect(details.getByTestId('no-relations')).toHaveText(['Not blocked by anything', 'Not blocking anything']);
    const glyph = details.getByRole('grid', { name: 'Children' }).getByRole('row').getByTestId('status');
    await expect(glyph).toHaveAttribute('data-glyph', /^Status/); // a shape of the status, not colour alone
  });

  test('children follow the store while the drawer is open', async ({ app, lif }) => {
    const parent = await lif.create('Holder', { type: 'epic' });
    await app.goto(`/items?item=${parent}`);
    const details = app.items.details();
    await expect(details).toContainText('Not blocking anything');
    const kid = await lif.create('Late kid', { parent });
    await expect(details.getByRole('grid', { name: 'Children' }).getByRole('row')).toHaveCount(1, { timeout: 5_000 });
    await expect(details.getByRole('heading', { name: /^Children/ })).toContainText('(1)');
    lif.update(kid, { status: 'completed' });
    await expect(details.getByRole('grid', { name: 'Children' }).getByRole('row').getByTestId('status')).toHaveAccessibleName('completed');
  });

  test('blocked by and blocking say where the link is written; a done blocker shows its status', async ({ app, lif }) => {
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
    const entry = (name: string) => blockedBy.getByRole('row').filter({ hasText: name });
    // Listed on the other item: a label after the title; written here: none.
    await expect(entry('Own blocker')).not.toContainText('on the other item');
    await expect(entry('Blocks subject')).toContainText('on the other item');
    // Narrow, the label is an icon with that name, so the title keeps room for about 20 characters.
    await expect(entry('Blocks subject').getByRole('img', { name: 'on the other item' })).toBeVisible();
    expect((await entry('Blocks subject').getByRole('gridcell', { name: 'Blocks subject' }).boundingBox())!.width).toBeGreaterThanOrEqual(140);
    await expect(entry('Done blocker').getByTestId('status')).toHaveAccessibleName('completed');
    await expect(entry('Own blocker').getByTestId('status')).toHaveAccessibleName('todo');
    const blocking = details.locator('section', { has: app.page.getByRole('heading', { name: 'Blocking', exact: true }) });
    await expect(blocking.getByRole('row').filter({ hasText: 'Later work' })).not.toContainText('on the other item');
    await expect(blocking.getByRole('row').filter({ hasText: 'Waits on subject' })).toContainText('on the other item');
    // The server's filters name the same items: those that block the subject, and those it blocks.
    const titles = async (filter: string) =>
      (await lif.graphql<{ items: { title: string }[] }>(`{ items(filter: { ${filter}: "${subject}" }) { title } }`)).items.map((i) => i.title);
    // The second cell of a row is its title (the first the type glyph).
    const listed = async (section: typeof blockedBy) => section.getByRole('row').evaluateAll((rows) => rows.map((row) => row.querySelectorAll('[role=gridcell]')[1].textContent));
    expect(await titles('blockingId')).toContain('Blocks subject');
    expect(await titles('blockedById')).toEqual(['Waits on subject']);
    expect(await listed(blockedBy)).toEqual(expect.arrayContaining(await titles('blockingId')));
    expect(await listed(blocking)).toEqual(expect.arrayContaining(await titles('blockedById')));
  });

  test('a completed blocker shows its status while another still blocks', async ({ app, lif }) => {
    const first = await lif.create('Blocker A');
    const second = await lif.create('Blocker B');
    const subject = await lif.create('Held', { blockedBy: first });
    lif.run(['update', subject, '--blocked-by', second]);
    await app.goto(`/items?item=${subject}`);
    const blockers = app.items.details().getByRole('grid', { name: 'Blocked by' }).getByRole('row');
    await expect(blockers).toHaveCount(2);
    lif.update(first, { status: 'completed' });
    await expect(blockers.filter({ hasText: 'Blocker A' }).getByTestId('status')).toHaveAccessibleName('completed', { timeout: 5_000 });
    await expect(blockers.filter({ hasText: 'Blocker B' }).getByTestId('status')).toHaveAccessibleName('todo');
    await expect(app.items.drawer().getByTestId('blocked').first()).toBeVisible();
  });

  test('an ancestor that gains a blocker adds it to an item that is blocked already', async ({ app, lif }) => {
    const gate = await lif.create('Gate one');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const subject = await lif.create('Held child', { parent });
    const other = await lif.create('Gate two');
    await app.goto(`/items?item=${subject}`);
    const blockers = app.items.details().getByRole('grid', { name: 'Blocked by' }).getByRole('row');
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
      (url) => url.pathname.endsWith('/graphql'),
      async (route) => {
        if (!(route.request().postData() ?? '').includes('"operationName":"BlockedIds"')) return route.fallback();
        await new Promise((resolve) => setTimeout(resolve, 600));
        await route.continue();
      }
    );
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    await app.goto(`/items?item=${subject}`);
    await expect(app.items.details().getByRole('grid', { name: 'Blocked by' }).getByRole('row')).toHaveCount(1);
    await app.page.waitForTimeout(1_500);
    expect(asks).toHaveLength(1);
  });

  test('one stored change reaches the open drawer as one new ask', async ({ app, lif }) => {
    const gate = await lif.create('Gate');
    const parent = await lif.create('Held parent', { type: 'epic', blockedBy: gate });
    const child = await lif.create('Inner task', { parent });
    await app.goto(`/items?item=${child}`);
    const blockers = app.items.details().getByRole('grid', { name: 'Blocked by' }).getByRole('row');
    await expect(blockers).toHaveCount(1);
    await app.page.waitForTimeout(1_000); // the opening asks have settled
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    lif.update(gate, { status: 'completed' });
    await expect(blockers).toHaveCount(0, { timeout: 5_000 });
    await app.page.waitForTimeout(1_500);
    expect(asks.length).toBeLessThanOrEqual(1);
  });

  test('the drawer fills without a live connection', async ({ app, lif }) => {
    const id = await lif.create('Offline body', { body: 'Text that arrives by query.' });
    await app.page.routeWebSocket(() => true, (socket) => socket.close());
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawer().getByRole('heading', { name: 'Offline body' })).toBeVisible();
    await expect(app.items.details().getByText('Text that arrives by query.')).toBeVisible();
  });

  test('an archived item shows its badges, title and file facts', async ({ app, lif }) => {
    const parent = await lif.create('Old parent', { type: 'epic' });
    const id = await lif.create('Old task', { status: 'completed', priority: 'high', tags: ['kept'], parent });
    lif.run(['archive']);
    // The server keeps an item that another process archives.
    await expect.poll(async () => (await lif.graphql<{ item: { archived: boolean } | null }>(`{ item(id: "${id}") { archived } }`)).item?.archived).toBe(true);
    const asks: string[] = [];
    app.page.on('request', (request) => {
      if (/operationName=ItemBody/.test(request.url()) || /"operationName":"ItemBody"/.test(request.postData() ?? '')) asks.push(request.url());
    });
    await app.goto(`/items?item=${id}`);
    const details = app.items.details();
    const drawer = app.items.drawer();
    await expect(drawer.getByRole('heading', { name: 'Old task' })).toBeVisible();
    await expect(details.getByText('Old parent').first()).toBeVisible();
    await app.page.waitForTimeout(1_500);
    expect(asks).toHaveLength(1);
    await expect(app.page.getByRole('list', { name: 'Tags' })).toContainText('kept');
    await expect(drawer.getByTestId('status').first()).toHaveAccessibleName('completed');
    await expect(drawer.getByText('Archived', { exact: true })).toBeVisible();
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
    await expect(app.items.drawer().getByTestId('blocked').first()).toBeVisible();
    await expect(details.getByRole('grid', { name: 'Blocked by' }).getByRole('row')).toContainText('Gate');
    await expect(details.getByRole('grid', { name: 'Blocked by' }).getByRole('row')).toContainText('from a parent');
    lif.update(gate, { status: 'completed' });
    await expect(app.items.drawer().getByTestId('blocked')).toHaveCount(0, { timeout: 5_000 });
    await expect(details.getByRole('grid', { name: 'Blocked by' }).getByRole('row')).toHaveCount(0);
    await app.goto(`/items?item=${free}`);
    await expect(app.items.drawer().getByTestId('blocked')).toHaveCount(0);
  });

  test('the File section names the Order once the item has one (beans-qknl)', async ({ app, lif }) => {
    const id = await lif.create('Ordered');
    await lif.create('Sibling');
    lif.run(['order', id, '--first']);
    await app.goto(`/items?item=${id}`);
    const times = app.items.details().getByTestId('file-times');
    await expect(times).toContainText(/ · Order \S+$/);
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

  test('remote media of the next item wait for their own click', async ({ app, lif }) => {
    const requested: string[] = [];
    await app.page.route('http://media.example.test/**', (route) => {
      requested.push(route.request().url());
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      return route.fulfill({ contentType: 'image/png', body: png });
    });
    // The same place in both texts, so a view that is reused for the next item meets another address there.
    const second = await lif.create('Second', { body: 'Intro\n\n![b](http://media.example.test/b.png)' });
    const first = await lif.create('First', { body: `Intro\n\n![a](http://media.example.test/a.png)\n\nNext: ${second}` });
    await app.goto(`/items?item=${first}`);
    const details = app.items.details();
    const placeholder = app.page.getByRole('button', { name: 'Load image from media.example.test' });
    await placeholder.click();
    await expect(details.locator('img')).toHaveCount(1);
    await details.getByRole('link', { name: second }).click();
    await expect(app.page.getByRole('heading', { name: 'Second', level: 2 })).toBeVisible();
    await expect(placeholder.last()).toBeVisible();
    await app.page.waitForLoadState('networkidle');
    expect(requested).toEqual(['http://media.example.test/a.png']);
  });

  test('an item ID in the description opens that item on top; other tokens stay text', async ({ app, lif }) => {
    const target = await lif.create('Target item');
    const id = await lif.create('Source', { body: `See ${target}, \`${target}\`, lif-nothing and x${target}.` });
    await app.goto(`/items?item=${id}`);
    const description = app.items.details().locator('section', { has: app.page.getByRole('heading', { name: 'Description' }) });
    const links = description.getByRole('link');
    await expect(links).toHaveText([target, target]);
    await expect(links.first()).toHaveAttribute('title', 'Target item');
    // A modifier click is the browser's: this page keeps its one item.
    const [tab] = await Promise.all([app.page.context().waitForEvent('page'), links.first().click({ modifiers: ['ControlOrMeta'] })]);
    await tab.close();
    expect(new URL(app.page.url()).searchParams.toString()).not.toContain(target);
    await links.first().click();
    await expect(app.page.getByRole('heading', { name: 'Target item', level: 2 })).toBeVisible();
    // The next step of the stack: the source item is still in the address before it.
    const items = new URL(app.page.url()).search;
    expect(items.indexOf(id)).toBeGreaterThan(-1);
    expect(items.indexOf(target)).toBeGreaterThan(items.indexOf(id));
  });

  test('an item link in the description dialog closes the dialog, then opens the item', async ({ app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the dialog opens from the clipped preview of a narrow sheet');
    const target = await lif.create('Target item');
    const long = Array.from({ length: 40 }, (_, n) => `Line ${n + 1}.`).join('\n\n');
    const id = await lif.create('Long source', { body: `First: ${target}\n\n${long}` });
    await app.goto(`/items?item=${id}`);
    await app.page.getByRole('button', { name: 'Read full description' }).click();
    const dialog = app.page.getByRole('dialog', { name: 'Long source: description' });
    await dialog.getByRole('link', { name: target }).click();
    await expect(dialog).toHaveCount(0);
    const heading = app.page.getByRole('heading', { name: 'Target item', level: 2 });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
  });
});
