import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Locator, Page } from '@playwright/test';
import { startServe } from '../scripts/harness.mjs';
import { SIZES } from '../src/lib/breakpoints';
import { test as lifTest, expect } from './fixtures';
import { App } from './pages';

// The Devices page, pairing and what an open page does when its sign-in or the server's version changes, against the real server
// (`--require-token --token-file`): the computer signs in with the token, a second browser context is the phone.

const TOKEN = 'an-invented-token-of-forty-characters-00';

type Server = {
  app: string;
  /** A folder the server serves the UI from, a copy of the build. */
  ui: string;
  /** Stops the server and starts it again on the same port and store. */
  restart(): Promise<void>;
  call(method: string, path: string): Promise<Response>;
  /** A browser of its own, signed in with a pairing code. */
  phone(browser: Browser, path?: string, opts?: { name?: string; ios?: boolean }): Promise<Page>;
};

const test = lifTest.extend<{ server: Server }>({
  server: async ({ lif }, use) => {
    const home = mkdtempSync(join(tmpdir(), 'lif-e2e-home-'));
    const tokenFile = join(home, 'token');
    writeFileSync(tokenFile, TOKEN, { mode: 0o600 });
    const ui = join(home, 'ui');
    cpSync(process.env.LIF_UI_DIR!, ui, { recursive: true });
    // The server builds the link of a pairing code from `--public-url`, so the port is picked first.
    const port = await freePort();
    const app = `http://127.0.0.1:${port}`;
    const args = ['--lif-path', lif.lifPath, '--ui-dir', ui, '--require-token', '--token-file', tokenFile, '--public-url', app];
    const options = { cwd: lif.projectDir, env: { HOME: home }, port };
    let { server } = await startServe(process.env.LIF_SERVE_BINARY!, args, options);
    const stop = () => new Promise((exited) => server.once('exit', exited) && server.kill());
    const call = (method: string, path: string) => fetch(`${app}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}` } });
    const contexts: { close(): Promise<void> }[] = [];
    await use({
      app,
      ui,
      call,
      async restart() {
        await stop();
        ({ server } = await startServe(process.env.LIF_SERVE_BINARY!, args, options));
      },
      async phone(browser, path = '/items', { name = 'Test phone', ios = false } = {}) {
        const context = await browser.newContext({ viewport: { ...SIZES.phone }, hasTouch: true });
        contexts.push(context);
        // iOS says whether the page runs as an installed app; no other browser has the property.
        if (ios) await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: false }));
        const page = await context.newPage();
        const { code } = await (await call('POST', '/api/pairing-code')).json();
        await page.goto(`${app}${path}`);
        await signIn(page, code, name);
        return page;
      }
    });
    await Promise.all(contexts.map((c) => c.close()));
    await stop();
    rmSync(home, { recursive: true, force: true });
  }
});

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((listening) => probe.listen(0, '127.0.0.1', listening));
  const { port } = probe.address() as AddressInfo;
  await new Promise((closed) => probe.close(closed));
  return port;
}

/** The sign-in page as a person uses it. */
async function signIn(page: Page, code: string, name = 'Test phone') {
  // Digits are the usual way in; a token is pasted.
  await expect(page.getByLabel('Pairing code')).toHaveAttribute('inputmode', 'numeric');
  await page.getByLabel('Pairing code').fill(code);
  await page.getByLabel('Name of this device').fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
}

/** The server is updated and restarted: the notice the open `page` shows then. */
async function newVersion(server: Server, page: Page) {
  const index = join(server.ui, 'index.html');
  const html = readFileSync(index, 'utf-8');
  const entry = /src="\.\/(assets\/[^"]+\.js)"/.exec(html)![1];
  cpSync(join(server.ui, entry), join(server.ui, 'assets/entry-newer.js'));
  writeFileSync(index, html.replace(entry, 'assets/entry-newer.js'));
  await server.restart();
  const notice = page.getByRole('status').filter({ hasText: 'A new version of lif is ready.' });
  await expect(notice).toBeVisible();
  return notice;
}

const signInPage = (page: Page) => page.getByRole('heading', { name: 'Sign in to this server' });

/** The computer: signed in with the token, at the Devices page through the menu, which desk and phone have. */
async function openDevices(page: Page, app: string) {
  await page.goto(`${app}/items?token=${TOKEN}`);
  await page.getByRole('button', { name: 'App settings' }).click();
  await page.getByRole('menuitem', { name: 'Devices' }).click();
  await expect(page.getByRole('heading', { name: 'Devices' })).toBeAttached();
}

test('the computer pairs a phone with the code of the dialog, sees it and removes it; the phone shows the sign-in page', async ({ server, page, browser }) => {
  const parts: string[] = [];
  page.on('request', (request) => parts.push(new URL(request.url()).pathname));
  await openDevices(page, server.app);
  await expect(page.getByText('No phone is paired yet.')).toBeVisible();
  // The dialog, with the QR code and its library, loads only when it is asked for.
  expect(parts.filter((path) => path.includes('pair-dialog'))).toEqual([]);

  await page.getByRole('button', { name: 'Pair a phone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pair a phone' });
  await expect(dialog.getByRole('img', { name: 'QR code with the sign-in link' })).toBeVisible();
  expect(parts.filter((path) => path.includes('pair-dialog'))).not.toEqual([]);
  const code = (await dialog.getByTestId('pairing-code').innerText()).replace(' ', '');
  await expect(dialog).toContainText(`open ${server.app}/ and type this code:`);
  await expect(dialog).toContainText(/Works once, for [45]:\d\d more minutes\./);

  const context = await browser.newContext({ viewport: { ...SIZES.phone }, hasTouch: true });
  const phone = await context.newPage();
  await phone.goto(`${server.app}/items`);
  await signIn(phone, code);
  await expect(dialog).toContainText('Test phone is paired. To install lif on an iPhone, tap Share there, then Add to Home Screen.', { timeout: 3_000 });
  // The page behind the dialog agrees with it.
  await expect(page.getByRole('list', { name: 'Signed-in devices', includeHidden: true })).toContainText('Test phone');
  await expect(page.getByText('No phone is paired yet.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Pair a phone' })).toBeFocused();

  // The phone sees its own row only, with Sign out.
  await phone.goto(`${server.app}/devices`);
  await expect(phone.getByText('Devices are managed on the computer that signed in with the access token.')).toBeVisible();
  await expect(phone.getByRole('list', { name: 'Signed-in devices' }).getByRole('listitem')).toHaveCount(1);
  await expect(phone.getByRole('button', { name: 'Pair a phone' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove Test phone' }).click();
  const question = page.getByRole('dialog', { name: 'Remove Test phone?' });
  await expect(question).toContainText('It is signed out at once and must pair again.');
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(signInPage(phone)).toBeVisible();
  await expect(page.getByText('No phone is paired yet.')).toBeVisible();
  await context.close();
});

test('closing the dialog ends the unused code', async ({ server, page }) => {
  await openDevices(page, server.app);
  await page.getByRole('button', { name: 'Pair a phone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pair a phone' });
  const code = (await dialog.getByTestId('pairing-code').innerText()).replace(' ', '');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(async () => (await (await server.call('GET', '/api/pairing-code')).json()).state).toBe('none');
  const answer = await fetch(`${server.app}/signin`, { method: 'POST', body: new URLSearchParams({ code, name: 'late' }), redirect: 'manual' });
  expect(answer.status).toBe(401);
});

test('Sign out on the own row of a paired phone asks first and leads to the sign-in page', async ({ server, browser }) => {
  const phone = await server.phone(browser, '/devices');
  // The page names itself on a phone, where no tab does.
  await expect(phone.getByRole('heading', { name: 'Devices' })).toBeInViewport();
  await phone.getByRole('button', { name: 'Sign out' }).click();
  const question = phone.getByRole('dialog', { name: 'Sign out?' });
  await expect(question).toContainText('You need a new code from your computer to sign in again.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  await phone.getByRole('button', { name: 'Sign out' }).click();
  await question.getByRole('button', { name: 'Sign out' }).click();
  await expect(signInPage(phone)).toBeVisible();
  await expect.poll(async () => (await (await server.call('GET', '/api/devices')).json()).devices.length).toBe(0);
});

test('after Remove the focus goes to the next row, then to "Pair a phone"', async ({ server, page, browser }) => {
  await server.phone(browser, '/items', { name: 'First phone' });
  await server.phone(browser, '/items', { name: 'Second phone' });
  await openDevices(page, server.app);
  const names = await page.locator('button[aria-label^="Remove "]').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')!));
  for (const [step, name] of names.entries()) {
    await page.getByRole('button', { name }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: names[step + 1] ?? 'Pair a phone' })).toBeFocused();
  }
});

test('the dialog outlives one lost request, gives up after two, and counts down by the server', async ({ server, page }) => {
  // The computer's clock is an hour ahead.
  await page.clock.install({ time: Date.now() + 3_600_000 });
  await openDevices(page, server.app);
  let lose = 1;
  await page.route('**/api/pairing-code', (route) => (route.request().method() === 'GET' && lose-- > 0 ? route.abort() : route.fallback()));
  await page.getByRole('button', { name: 'Pair a phone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pair a phone' });
  await expect(dialog).toContainText(/Works once, for [45]:\d\d more minutes\./);
  await expect.poll(() => lose).toBeLessThan(0);
  await expect(dialog.getByTestId('pairing-code')).toBeVisible();
  lose = Infinity;
  await expect(dialog).toContainText('The server did not answer.', { timeout: 10_000 });
});

test('a closed tab ends the unused code', async ({ server, page }) => {
  await openDevices(page, server.app);
  await page.getByRole('button', { name: 'Pair a phone' }).click();
  await expect(page.getByTestId('pairing-code')).toBeVisible();
  await page.goto('about:blank');
  await expect.poll(async () => (await (await server.call('GET', '/api/pairing-code')).json()).state).toBe('none');
});

test('no answer of the API is stored, and no query goes into an address', async ({ server, page }) => {
  const seen: string[] = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/')) seen.push(`${response.request().method()} ${url.pathname}${url.search} ${response.headers()['cache-control']}`);
  });
  await openDevices(page, server.app);
  await expect(page.getByText('No phone is paired yet.')).toBeVisible();
  expect(seen).toContain('POST /api/graphql no-store');
  expect(seen.filter((line) => !/^(POST \/api\/graphql|GET \/api\/devices) no-store$/.test(line))).toEqual([]);
});

test('a server without a token says that it answers only on this computer', async ({ lif, page }) => {
  await page.goto(`${lif.baseURL}/devices`);
  await expect(page.getByText('This server answers only on this computer.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Remote access' })).toBeVisible();
});

/** The storage takes no copy any more: the form's text is then lost with a reload. */
const fillStorage = (page: Page) =>
  page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });

test('Sign out removes every copy of typed text', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed before');
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed before, private');
  phone.once('dialog', (dialog) => void dialog.accept());
  await phone.goto(`${server.app}/devices`);
  const copies = () => phone.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('lif.form:')));
  expect(await copies()).toHaveLength(1);
  await phone.getByRole('button', { name: 'Sign out' }).click();
  await expect(phone.getByRole('dialog')).toContainText('Unsaved text on this device is deleted.');
  await phone.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(signInPage(phone)).toBeVisible();
  expect(await copies()).toEqual([]);
});

test('Sign out removes the copies of another tab too', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed in a tab, private');
  const copies = () => phone.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('lif.form:')));
  await phone.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
  expect(await copies()).toHaveLength(1);
  // No page that tab loads from here on may show the typed text, not even for a moment.
  let shown = false;
  phone.on('console', (message) => void (shown ||= message.text() === 'typed text shown'));
  await phone.addInitScript(() =>
    setInterval(() => {
      const fields = Array.from(document.querySelectorAll<HTMLInputElement>('input, textarea'), (field) => field.value);
      if ([...fields, document.body?.textContent ?? ''].some((text) => text.includes('private'))) console.log('typed text shown');
    }, 20)
  );
  const other = await phone.context().newPage();
  await other.goto(`${server.app}/devices`);
  await signOutHere(server, other);
  // The first tab is signed out with it and leaves. It may get to the sign-in page before the mark of the sign-out stands: its
  // copy then stays in storage until the next load there, which removes it unread.
  await expect(signInPage(phone)).toBeVisible();
  await nothingLeft(server, phone, app, id);
  expect(shown).toBe(false);
});

/** A form with typed text in one tab, and the Devices page in another of the same browser. */
async function twoTabs(server: Server, browser: Browser, id: string) {
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed in a tab, private');
  const other = await phone.context().newPage();
  return { phone, app, other };
}
const copiesOf = (page: Page) => page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('lif.form:')));
async function signOutHere(server: Server, page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(signInPage(page)).toBeVisible();
}
/** Signs the browser in again in `page` and shows that nothing of the old text is left, and that new text is kept again. */
async function nothingLeft(server: Server, page: Page, app: App, id: string) {
  const { code } = await (await server.call('POST', '/api/pairing-code')).json();
  await signIn(page, code);
  await page.goto(`${server.app}/items?item=${id}`);
  await expect(app.items.drawerTitle('Typed in a tab')).toBeVisible();
  await expect(app.edit.form()).toHaveCount(0);
  await expect(page.getByText('Unsaved text in')).toHaveCount(0);
  await expect.poll(() => copiesOf(page)).toEqual([]);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed after signing in');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(app.edit.title()).toHaveValue('Typed after signing in');
}

test('Sign out with a slow answer leaves another tab nothing', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const { phone, app, other } = await twoTabs(server, browser, id);
  await other.goto(`${server.app}/devices`);
  // The server signs out at once; the tab that asked hears of it late.
  await other.route(/\/signout$/, async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    await new Promise((resolve) => setTimeout(resolve, 4_000));
    await route.fulfill({ response });
  });
  await signOutHere(server, other);
  await expect(signInPage(phone)).toBeVisible();
  await nothingLeft(server, phone, app, id);
});

/** The server handles "Sign out" and the page gets no answer. */
const loseSignOutAnswer = (page: Page) =>
  page.route(
    /\/signout$/,
    async (route) => {
      await route.fetch({ maxRedirects: 0 });
      await route.abort('connectionreset');
    },
    { times: 1 }
  );

async function pressSignOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
}

test('a sign-out whose answer is lost takes the text of the other tabs', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const { phone, app, other } = await twoTabs(server, browser, id);
  await other.goto(`${server.app}/devices`);
  await loseSignOutAnswer(other);
  await pressSignOut(other);
  await expect(signInPage(other)).toBeVisible();
  await expect(signInPage(phone)).toBeVisible();
  await nothingLeft(server, phone, app, id);
});

test('"Try again" after a lost answer, which a signed-out device gets a 401 for, is no refusal', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const { phone, app, other } = await twoTabs(server, browser, id);
  await other.goto(`${server.app}/devices`);
  // The page cannot learn what it is before the button is pressed again: its own check gets no answer.
  const check = (url: URL) => url.href === `${server.app}/`;
  await other.route(check, (route) => route.abort('connectionreset'));
  await loseSignOutAnswer(other);
  await pressSignOut(other);
  const stays = other.getByRole('alert').filter({ hasText: 'This device is still signed in.' });
  const answered = other.waitForResponse(/\/signout$/);
  await stays.getByRole('button', { name: 'Try again' }).click();
  expect((await answered).status()).toBe(401);
  await other.unroute(check);
  await expect(signInPage(other)).toBeVisible({ timeout: 15_000 });
  await expect(signInPage(phone)).toBeVisible();
  await nothingLeft(server, phone, app, id);
});

test('a sign-out that never arrived takes no text once the server has said that the device is signed in', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed later');
  const phone = await server.phone(browser, '/devices');
  const app = new App(phone, server.app);
  await phone.route(/\/signout$/, (route) => route.abort('connectionreset'));
  const checked = phone.waitForResponse(`${server.app}/`);
  await pressSignOut(phone);
  expect((await checked).status()).toBe(200);
  // The same page goes on: to the item through the app, not by a load.
  await phone.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Items' }).click();
  await app.items.row('Typed later').click();
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed later, and kept');
  const { devices } = await (await server.call('GET', '/api/devices')).json();
  await server.call('DELETE', `/api/devices/${devices[0].id}`);
  await expect(signInPage(phone)).toBeVisible();
  const { code } = await (await server.call('POST', '/api/pairing-code')).json();
  await signIn(phone, code);
  await expect(phone).toHaveURL(`${server.app}/items?item=${id}`);
  await expect(app.edit.title()).toHaveValue('Typed later, and kept');
});

test('after "Sign out" elsewhere the page is blank also where its reload does not come', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const { phone, app, other } = await twoTabs(server, browser, id);
  await expect(app.edit.title()).toBeVisible();
  // An answer without content leaves the document in place, as a stopped reload does. Locators wait for such a navigation, so the
  // page tells of itself.
  await phone.route(
    (url) => url.pathname === '/items',
    (route) => route.fulfill({ status: 204 })
  );
  await phone.evaluate(() => setInterval(() => getComputedStyle(document.documentElement).display === 'none' && console.log('blank'), 100));
  const blank = phone.waitForEvent('console', { predicate: (message) => message.text() === 'blank', timeout: 10_000 });
  await other.goto(`${server.app}/devices`);
  await signOutHere(server, other);
  await blank;
});

test('the flag of the sign-in page leaves the address also with an "=", and nothing else of it changes', async ({ server, page }) => {
  await page.goto(`${server.app}/items?token=${TOKEN}`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.goto(`${server.app}/items?q=a%20b&text-kept=`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  expect(page.url()).toBe(`${server.app}/items?q=a%20b`);
});

test('Sign out reaches a tab that slept meanwhile', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed in a tab');
  const { phone, app, other } = await twoTabs(server, browser, id);
  phone.once('dialog', (dialog) => void dialog.accept());
  await phone.goto('about:blank');
  await other.goto(`${server.app}/devices`);
  await signOutHere(server, other);
  await phone.goto(`${server.app}/items?item=${id}`);
  await expect(signInPage(phone)).toBeVisible();
  await nothingLeft(server, phone, app, id);
});

test.describe('signed out', () => {
  const removePhone = async (server: Server) => {
    const { devices } = await (await server.call('GET', '/api/devices')).json();
    await server.call('DELETE', `/api/devices/${devices[0].id}`);
  };
  const TEXT = 'This device is signed out. Copy your text, then sign in.';
  const KEPT_LINE = 'Unsaved text in this tab comes back after you sign in. Keep the tab open.';

  /** A phone with a changed title in the open form. */
  async function typed(server: Server, browser: Browser, id: string) {
    const phone = await server.phone(browser, `/items?item=${id}`);
    const app = new App(phone, server.app);
    await app.edit.pencil().click();
    await app.edit.title().fill('Half typed, and more');
    return { phone, app };
  }

  test('with nothing unsaved the page reloads into the sign-in page and shows no item', async ({ server, lif, browser }) => {
    const id = await lif.create('Seen on the phone');
    const phone = await server.phone(browser, `/items?item=${id}`);
    await expect(phone.getByText('Seen on the phone').first()).toBeVisible();
    await removePhone(server);
    await expect(signInPage(phone)).toBeVisible();
    await expect(phone.getByText('Seen on the phone')).toHaveCount(0);
    await expect(phone.getByText(KEPT_LINE)).toBeHidden();
  });

  test('with text that has a copy the page reloads by itself, and the same item and form come back', async ({ server, lif, browser }) => {
    const id = await lif.create('Half typed');
    const { phone, app } = await typed(server, browser, id);
    // Neither the app nor the browser asks anything.
    const asked: string[] = [];
    phone.on('dialog', (dialog) => void (asked.push(dialog.type()), dialog.dismiss()));
    await removePhone(server);
    await expect(signInPage(phone)).toBeVisible();
    await expect(phone.getByText('Half typed')).toHaveCount(0);
    expect(asked).toEqual([]);
    await expect(phone.getByText(KEPT_LINE)).toBeVisible();
    await expect(phone.getByLabel('Pairing code')).toBeFocused();
    // A wrong code keeps the line.
    await phone.getByLabel('Pairing code').fill('1234 5678');
    await phone.getByRole('button', { name: 'Sign in' }).click();
    await expect(phone.getByRole('alert')).toBeVisible();
    await expect(phone.getByText(KEPT_LINE)).toBeVisible();
    const { code } = await (await server.call('POST', '/api/pairing-code')).json();
    await signIn(phone, code);
    await expect(phone).toHaveURL(`${server.app}/items?item=${id}`);
    await expect(app.edit.title()).toHaveValue('Half typed, and more');
    await expect(app.edit.form().getByText('Your unsaved text is back. Not saved.')).toBeVisible();
  });

  test('where the copy cannot be stored the page stays with the notice; once the form is discarded it reloads', async ({ server, lif, browser }) => {
    const { phone, app } = await typed(server, browser, await lif.create('Dropped'));
    await fillStorage(phone);
    await removePhone(server);
    const notice = phone.getByRole('alert').filter({ hasText: TEXT });
    await expect(notice).toBeVisible();
    await expect(app.edit.title()).toHaveValue('Half typed, and more');
    // One message: no paused-changes line and no connection state beside the notice.
    await expect(phone.getByText('Changes are paused.')).toHaveCount(0);
    await expect(phone.getByTestId('connection')).toHaveCount(0);
    // The drawer ends above the notice.
    const drawerEnd = await phone.getByRole('dialog').evaluate((node) => node.getBoundingClientRect().bottom);
    expect(drawerEnd).toBeLessThanOrEqual((await notice.boundingBox())!.y);
    await app.edit.cancel().click();
    await phone.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click();
    await expect(signInPage(phone)).toBeVisible();
  });

  for (const [dialog, field] of [['Complete', 'Summary'], ['Scrap', 'Reason']] as const) {
    test(`text in the ${dialog} dialog stays; Sign in works from there`, async ({ server, lif, browser }) => {
      await lif.create('To close');
      const phone = await server.phone(browser);
      const app = new App(phone, server.app);
      await app.items.rowMenu('To close').click();
      await app.items.menuEntry(dialog).click();
      await phone.getByRole('textbox', { name: field }).fill('What was done');
      await removePhone(server);
      const notice = phone.getByRole('alert').filter({ hasText: TEXT });
      await expect(notice).toBeVisible();
      await expect(phone.getByRole('textbox', { name: field })).toHaveValue('What was done');
      await notice.getByRole('button', { name: 'Sign in' }).click();
      const question = phone.getByRole('alert').filter({ hasText: 'Discard the text that cannot be kept and sign in?' });
      await expect(phone.getByText(TEXT)).toHaveCount(0);
      await expect(question.getByRole('button', { name: 'Keep editing' })).toBeFocused();
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(notice.getByRole('button', { name: 'Sign in' })).toBeFocused();
      await notice.getByRole('button', { name: 'Sign in' }).click();
      await question.getByRole('button', { name: 'Discard' }).click();
      await expect(signInPage(phone)).toBeVisible();
    });
  }

  test('a typed name of a saved view stays', async ({ server, page }) => {
    await page.goto(`${server.app}/items?sort=title&token=${TOKEN}`);
    await page.locator('main h1 button').click();
    await page.getByRole('menuitem', { name: 'Save as new view…' }).click();
    const name = page.getByRole('textbox', { name: 'Name of the new view' });
    await name.fill('Half a name');
    // The computer's own sign-in ends.
    await page.context().clearCookies();
    await server.restart();
    await expect(page.getByRole('alert').filter({ hasText: TEXT })).toBeVisible();
    await expect(name).toHaveValue('Half a name');
  });

  test('a reload that does not help happens once', async ({ server, page }) => {
    let loads = 0;
    page.on('framenavigated', (frame) => frame === page.mainFrame() && loads++);
    await page.goto(`${server.app}/items?token=${TOKEN}`);
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    loads = 0;
    // A proxy that refuses the page's own check but serves the page.
    await page.route(`${server.app}/`, (route) => (route.request().resourceType() === 'fetch' ? route.fulfill({ status: 401, body: 'no' }) : route.fallback()));
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(page.getByRole('alert').filter({ hasText: 'This device is signed out.' })).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(loads).toBe(1);
  });

  test('a page the browser brings back asks again', async ({ server, page }) => {
    await page.goto(`${server.app}/items?token=${TOKEN}`);
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    const asked = page.waitForRequest((request) => request.url() === `${server.app}/` && request.resourceType() === 'fetch', { timeout: 3_000 });
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await asked;
  });
});

test('a new server version is offered after the socket starts again; Later hides it until the next one', async ({ server, page }) => {
  await page.goto(`${server.app}/items?token=${TOKEN}`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  const notice = page.getByRole('status').filter({ hasText: 'A new version of lif is ready.' });

  const index = join(server.ui, 'index.html');
  // The entry script under another name is a new build to the page; the file keeps working.
  const release = async (name: string) => {
    const html = readFileSync(index, 'utf-8');
    const entry = /src="\.\/(assets\/[^"]+\.js)"/.exec(html)![1];
    cpSync(join(server.ui, entry), join(server.ui, `assets/${name}.js`));
    writeFileSync(index, html.replace(entry, `assets/${name}.js`));
    await server.restart();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  };
  await expect(notice).toHaveCount(0);
  await server.restart();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(notice).toHaveCount(0);

  await release('entry-second');
  await notice.getByRole('button', { name: 'Later' }).click();
  await server.restart();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(notice).toHaveCount(0);

  await release('entry-third');
  await notice.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('script[src$="entry-third.js"]')).toHaveCount(1);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(notice).toHaveCount(0);
});

test('Reload of a new version goes at once where the form text has a copy, and the text is back', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed over');
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed over, not saved');
  const notice = await newVersion(server, phone);
  await notice.getByRole('button', { name: 'Reload' }).click();
  await expect(phone.locator('script[src$="entry-newer.js"]')).toHaveCount(1);
  await expect(app.edit.title()).toHaveValue('Typed over, not saved');
});

test('Reload of a new version asks before it drops typed text', async ({ server, lif, browser }) => {
  const id = await lif.create('Typed over');
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Typed over, not saved');
  await fillStorage(phone);
  const notice = await newVersion(server, phone);
  await notice.getByRole('button', { name: 'Reload' }).click();
  const question = phone.getByRole('alert').filter({ hasText: 'Discard the text that cannot be kept and reload?' });
  await expect(question.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(notice.getByRole('button', { name: 'Reload' })).toBeFocused();
  await expect(app.edit.title()).toHaveValue('Typed over, not saved');
  await notice.getByRole('button', { name: 'Reload' }).click();
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(phone.locator('script[src$="entry-newer.js"]')).toHaveCount(1);
});

test('the question of Reload goes once the text is saved', async ({ server, lif, browser }) => {
  const id = await lif.create('Saved meanwhile');
  const phone = await server.phone(browser, `/items?item=${id}`);
  const app = new App(phone, server.app);
  await app.edit.pencil().click();
  await app.edit.title().fill('Saved meanwhile, indeed');
  await fillStorage(phone);
  const notice = await newVersion(server, phone);
  await notice.getByRole('button', { name: 'Reload' }).click();
  const question = phone.getByRole('alert').filter({ hasText: 'Discard the text that cannot be kept and reload?' });
  await expect(question).toBeVisible();
  await app.edit.save().click();
  await expect(question).toHaveCount(0);
  await expect(notice).toBeVisible();
});

test('a notice stays clear of the foot of a wide edit form', async ({ server, lif, page }) => {
  await page.setViewportSize(SIZES.desktop);
  const id = await lif.create('Wide form');
  await page.goto(`${server.app}/items?item=${id}&token=${TOKEN}`);
  const app = new App(page, server.app);
  await app.edit.pencil().click();
  // A desk opens the form over the whole width.
  await expect(page.getByRole('button', { name: 'Collapse', exact: true })).toBeVisible();
  await app.edit.title().fill('Wide form, not saved');
  const line = app.edit.form().getByText('Not saved', { exact: true });
  await expect(line).toBeVisible();
  const notice = await newVersion(server, page);
  await expect.poll(async () => (await line.boundingBox())!.y + (await line.boundingBox())!.height - (await notice.boundingBox())!.y).toBeLessThanOrEqual(0);
});

test('a phone browser other than iOS shows no install hint', async ({ server, browser }) => {
  const phone = await server.phone(browser);
  await expect(phone.getByText('Add lif to your home screen.')).toHaveCount(0);
});

test('the install hint and a part that did not load stand one above the other, under the page', async ({ server, lif, browser }) => {
  for (let n = 0; n < 12; n++) await lif.create(`Row ${n}`);
  const phone = await server.phone(browser, '/items', { ios: true });
  const hint = phone.getByRole('status').filter({ hasText: 'Add lif to your home screen.' });
  await expect(hint).toBeVisible();
  // Each notice is a node of its own, so a screen reader hears the next one too.
  await hint.evaluate((node) => node.setAttribute('data-first', ''));
  // It waits while a drawer is open.
  await phone.getByText('Row 3').click();
  await expect(phone.getByRole('dialog')).toBeVisible();
  await expect(hint).toBeHidden();
  await phone.keyboard.press('Escape');
  await expect(hint).toBeVisible();

  await phone.route('**/assets/help-dialog*.js', (route) => route.abort());
  await expect(phone.locator('[data-first]')).toHaveCount(1);
  await phone.getByRole('button', { name: 'Help (?)' }).click();
  const failed = phone.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
  await expect(failed).toBeVisible();
  const [first, second] = [(await failed.boundingBox())!, (await hint.boundingBox())!].sort((a, b) => a.y - b.y);
  expect(first.y + first.height).toBeLessThanOrEqual(second.y);
  // Scrolled to the end, the whole page is above the notices.
  await phone.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await phone.getByRole('main').boundingBox())!.y + (await phone.getByRole('main').boundingBox())!.height).toBeLessThanOrEqual(first.y + 1);
});

test('a notice that takes the place of another is a new element', async ({ server, browser }) => {
  const phone = await server.phone(browser, '/items', { ios: true });
  const hint = phone.getByRole('status').filter({ hasText: 'Add lif to your home screen.' });
  await hint.evaluate((node) => node.setAttribute('data-first', ''));
  const index = join(server.ui, 'index.html');
  const html = readFileSync(index, 'utf-8');
  const entry = /src="\.\/(assets\/[^"]+\.js)"/.exec(html)![1];
  cpSync(join(server.ui, entry), join(server.ui, 'assets/entry-keyed.js'));
  writeFileSync(index, html.replace(entry, 'assets/entry-keyed.js'));
  await server.restart();
  await expect(phone.getByRole('status').filter({ hasText: 'A new version of lif is ready.' })).toBeVisible();
  await expect(phone.locator('[data-first]')).toHaveCount(0);
});

test('a phone browser shows the install hint until it is dismissed once', async ({ server, browser }) => {
  const phone = await server.phone(browser, '/items', { ios: true });
  const hint = phone.getByRole('status').filter({ hasText: 'Add lif to your home screen. Tap Share, then Add to Home Screen.' });
  await expect(hint).toBeVisible();
  await hint.getByRole('button', { name: 'Not now' }).click();
  await expect(hint).toHaveCount(0);
  await phone.reload();
  await expect(phone.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(hint).toHaveCount(0);
});

test('a computer shows no install hint, and the app registers no service worker', async ({ server, page }) => {
  await page.goto(`${server.app}/items?token=${TOKEN}`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await expect(page.getByText('Add lif to your home screen.')).toHaveCount(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('text and buttons keep clear of notch, status bar and home indicator in both orientations', async ({ server, browser }) => {
  const phone = await server.phone(browser);
  await expect(phone.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
  const session = await phone.context().newCDPSession(phone);
  // Portrait has the top bar and the bottom bar, landscape the navigation column: whatever of them shows.
  const controls = phone.locator('header button:visible, nav a:visible, aside button:visible');
  for (const insets of [
    { top: 47, bottom: 34, left: 0, right: 0 },
    { top: 0, bottom: 21, left: 47, right: 47 }
  ]) {
    await session.send('Emulation.setSafeAreaInsetsOverride' as never, { insets } as never);
    if (insets.left) await phone.setViewportSize({ width: SIZES.phone.height, height: SIZES.phone.width });
    const { width, height } = phone.viewportSize()!;
    await expect(controls.first()).toBeVisible();
    // Polled: the layout of the new size settles first.
    await expect
      .poll(() =>
        controls.evaluateAll(
          (parts, { insets, width, height }) =>
            parts.length < 4
              ? ['too few controls']
              : parts
                  .map((part) => ({ part, box: part.getBoundingClientRect() }))
                  .filter(({ box }) => box.width > 0 && (box.top < insets.top || box.left < insets.left || box.right > width - insets.right || box.bottom > height - insets.bottom))
                  .map(({ part, box }) => `${part.getAttribute('aria-label') ?? part.textContent} at ${box.left},${box.top}`),
          { insets, width, height }
        )
      )
      .toEqual([]);
  }
});

test('a drawer, a dialog and a bottom sheet keep clear of the safe areas', async ({ server, lif, browser }) => {
  const id = await lif.create('Inside the lines');
  const phone = await server.phone(browser, '/devices');
  const session = await phone.context().newCDPSession(phone);
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  await session.send('Emulation.setSafeAreaInsetsOverride' as never, { insets } as never);
  const { height } = SIZES.phone;
  /** The buttons and links of the open layer that stand outside the safe area. */
  const outside = (selector: string) =>
    phone.locator(selector).evaluateAll((parts, { top, bottom }) => (parts.length === 0 ? ['nothing'] : parts.map((part) => ({ part, box: part.getBoundingClientRect() })).filter(({ box }) => box.width > 0 && box.height > 0 && (box.top < top || box.bottom > bottom)).map(({ part }) => part.getAttribute('aria-label') ?? part.textContent)), { top: insets.top, bottom: height - insets.bottom });

  await phone.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(() => outside('[role="dialog"] button')).toEqual([]);
  await phone.keyboard.press('Escape');

  await phone.goto(`${server.app}/items?item=${id}`);
  await expect(phone.getByRole('dialog').getByRole('button', { name: 'Close' })).toBeVisible();
  await expect.poll(() => outside('[role="dialog"]')).toEqual([]);
  await phone.keyboard.press('Escape');
  await expect(phone.getByRole('dialog')).toHaveCount(0);

  await phone.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect.poll(() => outside('[role="dialog"]')).toEqual([]);
});

test('the palette, a centred dialog and the filter popover keep clear of the safe areas, upright and turned', async ({ server, browser }) => {
  const phone = await server.phone(browser);
  const session = await phone.context().newCDPSession(phone);
  const inset = (insets: { top: number; bottom: number; left: number; right: number }) => session.send('Emulation.setSafeAreaInsetsOverride' as never, { insets } as never);
  const box = async (locator: Locator) => (await locator.boundingBox())!;

  await inset({ top: 47, bottom: 34, left: 0, right: 0 });
  await phone.getByRole('button', { name: /Find an item or action/ }).click();
  const field = phone.getByRole('combobox');
  await expect(field).toBeVisible();
  await expect.poll(async () => (await box(field)).y).toBeGreaterThanOrEqual(47);
  await expect.poll(async () => { const list = await box(phone.getByRole('listbox')); return list.y + list.height; }).toBeLessThanOrEqual(SIZES.phone.height - 34);
  await phone.keyboard.press('Escape');
  await expect(phone.getByRole('dialog')).toHaveCount(0);

  await inset({ top: 0, bottom: 21, left: 47, right: 47 });
  const { width, height } = { width: SIZES.phone.height, height: SIZES.phone.width };
  await phone.setViewportSize({ width, height });
  const within = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    // The box when it stands outside, so that a failure says where.
    await expect.poll(async () => { const at = await box(locator); return at.x >= 47 && at.x + at.width <= width - 47 && at.y >= 0 && at.y + at.height <= height - 21 ? 'inside' : JSON.stringify(at); }).toBe('inside');
  };
  await phone.getByRole('button', { name: 'Help (?)' }).click();
  await within(phone.getByRole('dialog', { name: 'Legend and keys' }));
  await phone.keyboard.press('Escape');
  await phone.getByRole('button', { name: 'Filter', exact: true }).click();
  await within(phone.getByRole('dialog'));
});
