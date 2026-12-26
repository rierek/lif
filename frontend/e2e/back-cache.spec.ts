import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServe, homeEnv } from '../scripts/harness.mjs';
import { test as lifTest, expect } from './fixtures';
import { App } from './pages';

// A page the browser keeps in memory (back/forward cache) may hear nothing of a "Sign out" in another tab: WebKit gives a restored
// page no `storage` event. Playwright turns that cache off in Chromium and runs a shell that has none, so this file asks for the
// whole browser with the cache on, and each test proves with `persisted` that Back restored the page. Chromium does send the
// event after a restore; the test stops it, to stand on what WebKit gives. Playwright's WebKit keeps no page in memory, so this
// cannot run there.

const TOKEN = 'an-invented-token-of-forty-characters-00';

const test = lifTest.extend<{ server: string }>({
  server: async ({ lif }, use) => {
    const home = mkdtempSync(join(tmpdir(), 'lif-e2e-home-'));
    const tokenFile = join(home, 'token');
    writeFileSync(tokenFile, TOKEN, { mode: 0o600 });
    const args = ['--lif-path', lif.lifPath, '--ui-dir', process.env.LIF_UI_DIR!, '--require-token', '--token-file', tokenFile];
    const { server, port } = await startServe(process.env.LIF_SERVE_BINARY!, args, { cwd: lif.projectDir, env: homeEnv(home) });
    await use(`http://127.0.0.1:${port}`);
    await new Promise((exited) => server.once('exit', exited) && server.kill());
    rmSync(home, { recursive: true, force: true });
  }
});

test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

for (const after of ['nobody signed in', 'another sign-in']) {
  test(`Back to a page from before a sign-out shows none of its text, with ${after}`, async ({ server, lif, page, context }) => {
    const id = await lif.create('Typed in a tab');
    // Added before the app's own listener, which therefore never hears the event.
    await page.addInitScript(() => addEventListener('storage', (event) => event.stopImmediatePropagation()));
    // Only a paired phone has "Sign out": one signs in with a code, as a person does.
    const { code } = await (await fetch(`${server}/api/pairing-code`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } })).json();
    await page.goto(`${server}/items?item=${id}`);
    await page.getByLabel('Pairing code').fill(code);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const app = new App(page, server);
    await app.edit.pencil().click();
    await app.edit.title().fill('Typed in a tab, private');
    // Kept over the reload that follows the restore.
    await page.evaluate(() => addEventListener('pageshow', (event) => event.persisted && sessionStorage.setItem('test.restored', 'yes')));
    // To another site and not to `about:blank`, which shares the memory of the page that leaves.
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto(server.replace('127.0.0.1', 'localhost'));

    const other = await context.newPage();
    await other.goto(`${server}/devices`);
    await other.getByRole('button', { name: 'Sign out' }).click();
    await other.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
    const signInPage = other.getByRole('heading', { name: 'Sign in to this server' });
    await expect(signInPage).toBeVisible();
    if (after === 'another sign-in') await other.goto(`${server}/items?token=${TOKEN}`);

    await page.goBack({ waitUntil: 'commit' });
    if (after === 'another sign-in') await expect(app.items.drawerTitle('Typed in a tab')).toBeVisible();
    else await expect(page.getByRole('heading', { name: 'Sign in to this server' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.restored'))).toBe('yes');
    await expect(app.edit.form()).toHaveCount(0);
    await expect(page.getByText('Unsaved text in')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('lif.form:')))).toEqual([]);
  });
}
