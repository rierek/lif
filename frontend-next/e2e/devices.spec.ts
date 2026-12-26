import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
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
  /** A browser of its own, signed in with a pairing code as "Test phone". */
  phone(browser: Browser, path?: string): Promise<Page>;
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
      async phone(browser, path = '/items') {
        const context = await browser.newContext({ viewport: { ...SIZES.phone }, hasTouch: true });
        contexts.push(context);
        const page = await context.newPage();
        const { code } = await (await call('POST', '/api/pairing-code')).json();
        await page.goto(`${app}${path}`);
        await signIn(page, code);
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
async function signIn(page: Page, code: string) {
  await page.getByLabel('Pairing code').fill(code);
  await page.getByLabel('Name of this device').fill('Test phone');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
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
  await expect(dialog).toContainText('Test phone is paired. To install lif, tap Share there, then Add to Home Screen.', { timeout: 3_000 });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('list', { name: 'Signed-in devices' })).toContainText('Test phone');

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

test('Sign out on the own row of a paired phone leads to the sign-in page', async ({ server, browser }) => {
  const phone = await server.phone(browser, '/devices');
  await phone.getByRole('button', { name: 'Sign out' }).click();
  await expect(signInPage(phone)).toBeVisible();
  await expect.poll(async () => (await (await server.call('GET', '/api/devices')).json()).devices.length).toBe(0);
});

test('a server without a token says that it answers only on this computer', async ({ lif, page }) => {
  await page.goto(`${lif.baseURL}/devices`);
  await expect(page.getByText('This server answers only on this computer.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Remote access' })).toBeVisible();
});

test.describe('signed out', () => {
  const removePhone = async (server: Server) => {
    const { devices } = await (await server.call('GET', '/api/devices')).json();
    await server.call('DELETE', `/api/devices/${devices[0].id}`);
  };

  test('with nothing unsaved the page reloads into the sign-in page and shows no item', async ({ server, lif, browser }) => {
    const id = await lif.create('Seen on the phone');
    const phone = await server.phone(browser, `/items?item=${id}`);
    await expect(phone.getByText('Seen on the phone').first()).toBeVisible();
    await removePhone(server);
    await expect(signInPage(phone)).toBeVisible();
    await expect(phone.getByText('Seen on the phone')).toHaveCount(0);
  });

  test('with unsaved text the page stays; Sign in asks the leave question, then returns to the item', async ({ server, lif, browser }) => {
    const id = await lif.create('Half typed');
    const phone = await server.phone(browser, `/items?item=${id}`);
    const app = new App(phone, server.app);
    await app.edit.pencil().click();
    await app.edit.title().fill('Half typed, and more');
    await removePhone(server);
    const notice = phone.getByRole('alert').filter({ hasText: 'This device is signed out. Your text is not saved.' });
    await expect(notice).toBeVisible();
    await expect(app.edit.title()).toHaveValue('Half typed, and more');

    await notice.getByRole('button', { name: 'Sign in' }).click();
    await phone.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Half typed, and more');
    await notice.getByRole('button', { name: 'Sign in' }).click();
    await phone.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click();
    await expect(signInPage(phone)).toBeVisible();
    const { code } = await (await server.call('POST', '/api/pairing-code')).json();
    await signIn(phone, code);
    await expect(phone).toHaveURL(`${server.app}/items?item=${id}`);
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

test('a phone browser shows the install hint until it is dismissed once', async ({ server, browser }) => {
  const phone = await server.phone(browser);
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
