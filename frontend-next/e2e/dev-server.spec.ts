import { type ChildProcess, spawn } from 'node:child_process';
import { test, expect } from './fixtures';

// `pnpm dev` has no lif-serve in front of the page: the Vite dev server must give the page its own <base>.
test('a deep link opens in the dev server and reaches the API through its proxy', async ({ page, lif }, testInfo) => {
  const id = await lif.create('Dev Deep');
  const port = 24900 + (Number(new URL(lif.baseURL).port) % 100);
  const vite: ChildProcess = spawn('pnpm', ['exec', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
    // Its own Vite cache: two dev servers (desk and phone project) must not share one.
    env: { ...process.env, LIF_DEV_API: lif.baseURL, LIF_VITE_CACHE: testInfo.outputPath('vite-cache') },
    stdio: 'pipe'
  });
  try {
    for (let i = 0; i < 200; i++) {
      if ((await fetch(`http://127.0.0.1:${port}/`).catch(() => null))?.ok) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const failed: string[] = [];
    page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));
    await page.goto(`http://127.0.0.1:${port}/items/${id}/details`);
    await expect(page.getByRole('dialog').getByText('Dev Deep')).toBeVisible();
    expect(await page.evaluate(() => document.baseURI)).toBe(`http://127.0.0.1:${port}/`);
    expect(failed).toEqual([]);
  } finally {
    vite.kill();
  }
});
