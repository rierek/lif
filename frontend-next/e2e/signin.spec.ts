import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServe } from '../scripts/harness.mjs';
import { test as lifTest, expect } from './fixtures';
import { PREFIX, startStrippingProxy } from './proxy';

// Sign-in and the installed app in a real browser: the form sends its own Origin, the cookie comes back, and the preflight is the
// browser's own. Runs in WebKit too (`pnpm test:webkit`). The rules of the server are tested in internal/commands/serve_signin_test.go.

const TOKEN = 'an-invented-token-of-forty-characters-00';
const NOTES_PAGE = '<!doctype html><title>notes</title>';

type Server = { app: string; direct: string; notes: string; call(method: string, path: string): Promise<Response> };

/** lif-serve with a kept token on the store of the test, behind the proxy that strips a prefix, and a page of another, listed origin. */
const test = lifTest.extend<{ server: Server; publicUrl: string }>({
  publicUrl: ['', { option: true }],
  server: async ({ lif, publicUrl }, use) => {
    const home = mkdtempSync(join(tmpdir(), 'lif-e2e-home-'));
    const tokenFile = join(home, 'token');
    writeFileSync(tokenFile, TOKEN, { mode: 0o600 });
    const other = createServer((_, res) => res.setHeader('Content-Type', 'text/html').end(NOTES_PAGE));
    await new Promise<void>((listening) => other.listen(0, '127.0.0.1', listening));
    const notes = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;

    const args = ['--lif-path', lif.lifPath, '--ui-dir', process.env.LIF_UI_DIR!, '--require-token', '--token-file', tokenFile, '--cors-origin', notes];
    if (publicUrl) args.push('--public-url', publicUrl);
    const { server, port } = await startServe(process.env.LIF_SERVE_BINARY!, args, { cwd: lif.projectDir, env: { HOME: home } });
    const proxy = await startStrippingProxy(port);
    const app = `http://127.0.0.1:${proxy.port}${PREFIX}`;
    await use({ app, direct: `http://127.0.0.1:${port}`, notes, call: (method, path) => fetch(`${app}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}` } }) });

    await proxy.close();
    other.close();
    await new Promise((exited) => server.once('exit', exited) && server.kill());
    rmSync(home, { recursive: true, force: true });
  }
});

test('a phone signs in with a code, lands on the page it asked for, and is locked out by its removal', async ({ server, page }) => {
  const { code } = await (await server.call('POST', '/api/pairing-code')).json();
  await page.goto(`${server.app}/items?tag=x`);
  await expect(page.getByRole('heading', { name: 'Sign in to this server' })).toBeVisible();

  await page.getByLabel('Pairing code').fill('1234 5678');
  await page.getByLabel('Name of this device').fill('Test phone');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('This code does not work. Codes work once and for five minutes.');

  await page.goto(`${server.app}/items?tag=x`);
  await page.getByLabel('Pairing code').fill(`${code.slice(0, 4)} ${code.slice(4)}`);
  await page.getByLabel('Name of this device').fill('Test phone');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(`${server.app}/items?tag=x`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');

  const [cookie] = (await page.context().cookies()).filter((c) => c.name.startsWith('lif_session_'));
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
  expect(cookie.value).not.toContain(TOKEN);
  expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 24 * 3600);

  const { devices } = await (await server.call('GET', '/api/devices')).json();
  expect(devices).toEqual([expect.objectContaining({ name: 'Test phone', manager: false, connected: true })]);
  expect((await server.call('DELETE', `/api/devices/${devices[0].id}`)).status).toBe(204);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'stale');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to this server' })).toBeVisible();
});

test.describe('with an https public URL that has a path', () => {
  test.use({ publicUrl: 'https://box.example/lif' });

  for (const way of ['link', 'form'] as const) {
    test(`the ${way} signs in under the address of the listener, or says why not`, async ({ server, page, browserName }) => {
      if (way === 'link') {
        await page.goto(`${server.direct}/items?tag=x&token=${TOKEN}`);
      } else {
        await page.goto(`${server.direct}/items?tag=x`);
        await page.getByLabel('Pairing code').fill(TOKEN);
        await page.getByRole('button', { name: 'Sign in' }).click();
      }
      if (browserName === 'webkit') {
        // WebKit keeps no Secure cookie on http://127.0.0.1.
        await expect(page.getByRole('alert')).toHaveText(
          'This browser did not keep the sign-in at this address. Open lif at https://box.example/lif/ instead.'
        );
        return;
      }
      await expect(page).toHaveURL(`${server.direct}/items?tag=x`);
      await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    });
  }
});

test('a page of a listed origin reads the API with the token', async ({ server, page }) => {
  await page.goto(server.notes);
  const read = (headers: Record<string, string>) =>
    page.evaluate(
      async ([url, sent]) => {
        const body = JSON.stringify({ query: '{ __typename }' });
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...sent }, body });
        return [res.status, res.ok && (await res.json()).data.__typename];
      },
      [`${server.app}/api/graphql`, headers] as const
    );
  expect(await read({ Authorization: `Bearer ${TOKEN}` })).toEqual([200, 'Query']);
  expect(await read({})).toEqual([401, false]);
});

test('the app can be put on the home screen and registers no service worker', async ({ server, page }) => {
  await page.goto(`${server.app}/items/x?token=${TOKEN}`);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  const link = (rel: string) => page.locator(`link[rel="${rel}"]`).evaluate((el: HTMLLinkElement) => el.href);
  expect(await link('manifest')).toBe(`${server.app}/manifest.webmanifest`);
  expect(await link('apple-touch-icon')).toBe(`${server.app}/icons/apple-touch-icon.png`);

  // The phone asks for these without the cookie.
  const answer = await fetch(await link('manifest'));
  expect(answer.headers.get('content-type')).toBe('application/manifest+json');
  const manifest = await answer.json();
  expect(manifest).toMatchObject({ name: 'lif', display: 'standalone', start_url: './', scope: './' });
  expect(manifest).not.toHaveProperty('id');
  expect(manifest.icons.map((icon: { sizes: string; purpose?: string }) => [icon.sizes, icon.purpose])).toEqual([
    ['192x192', undefined],
    ['512x512', undefined],
    ['512x512', 'maskable']
  ]);
  for (const src of [...manifest.icons.map((icon: { src: string }) => icon.src), 'icons/apple-touch-icon.png']) {
    const icon = await fetch(`${server.app}/${src}`);
    expect([src, icon.status, icon.headers.get('content-type')]).toEqual([src, 200, 'image/png']);
  }

  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});
