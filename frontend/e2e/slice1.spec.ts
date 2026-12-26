import { test, expect } from './app';

// Slice 1 in one walk: open the app, see the items, switch the theme, follow a change from the CLI,
// lose the server and get it back. Runs on the desk and phone projects (see playwright.config.ts).

test.describe('slice 1: open the new UI and see items live', () => {
  test('opens live behind the proxy, shows the items table, follows the CLI, survives a restart', async ({ app, lif }) => {
    await lif.create('Walk one', { status: 'todo', type: 'task', priority: 'high' });
    await lif.create('Walk two', { status: 'draft', type: 'bug', priority: 'low' });

    // 1: the page loads and the indicator says live.
    await app.goto('/items');
    await expect(app.page).toHaveURL(/\/lif\/items$/);
    await expect(app.connection.root()).toHaveAttribute('data-state', 'live');

    // 2: the table shows status, type and priority of the fixture store.
    // A phone starts with Status and Title; `show=` shows the columns a phone hides.
    await app.goto('/items?show=type&show=priority&show=id');
    await expect(app.items.table()).toBeVisible();
    await expect(app.items.row(/Walk one/)).toBeVisible();
    expect(await app.items.badges(/Walk one/)).toEqual({ status: 'todo', type: 'task', priority: 'high' });
    expect(await app.items.badges(/Walk two/)).toEqual({ status: 'draft', type: 'bug', priority: 'low' });
    const configured = (await lif.graphql<{ statuses: { name: string }[] }>('{ statuses { name } }')).statuses.map((s) => s.name);
    await expect(app.items.sections()).toHaveCount(configured.length);

    // 4: a change with the CLI shows within 2 s.
    const id = lif.run(['create', '--json', 'Walk three', '-t', 'task', '-s', 'todo']).match(/"id":\s*"([^"]+)"/)![1];
    await expect(app.items.row(/Walk three/)).toBeVisible({ timeout: 2000 });
    lif.run(['update', id, '--status', 'in-progress']);
    await expect.poll(async () => (await app.items.badges(/Walk three/)).status, { timeout: 2000 }).toBe('in-progress');

    // 5: stop the server: stale. After the restart the rows are live again.
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale');
    await expect(app.items.row(/Walk one/)).toBeVisible();
    await lif.startServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'live', { timeout: 5000 });
    lif.run(['create', 'Walk four', '-t', 'task']);
    await expect(app.items.row(/Walk four/)).toBeVisible({ timeout: 2000 });
  });

  test('the theme control switches light, dark and system, and the table follows', async ({ app, lif, page }) => {
    await lif.create('Themed', { status: 'in-progress', type: 'task' });
    await page.emulateMedia({ colorScheme: 'light' });
    await app.goto('/items');
    await expect(app.items.row(/Themed/)).toBeVisible();
    const glyph = app.items.row(/Themed/).getByTestId('status');

    await app.theme.choose('Light');
    await expect.poll(app.theme.isDark).toBe(false);
    const light = await app.theme.lightness();
    await expect(glyph).toHaveCSS('color', 'color(srgb 0.796863 0.313726 0.0345098)'); // Latte peach, darkened to keep 3:1

    await app.theme.choose('Dark');
    await expect.poll(app.theme.isDark).toBe(true);
    expect(await app.theme.lightness()).toBeLessThan(light);
    await expect(glyph).toHaveCSS('color', 'color(srgb 0.980392 0.701961 0.529412)'); // Mocha peach

    await app.theme.choose('System');
    await expect.poll(app.theme.isDark).toBe(false); // the emulated scheme is light
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(app.theme.isDark).toBe(true);
  });
});
