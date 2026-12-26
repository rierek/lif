import { type ChildProcess, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { stopProcess } from '../scripts/harness.mjs';
import { test, expect } from './fixtures';

// Vite as a Node script: Windows starts no `pnpm.cmd` without a shell, and killing a shell would leave Vite running.
const VITE = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');

// `pnpm dev` has no lif-serve in front of the page: the Vite dev server must give the page its own <base>.
test('a deep link opens in the dev server and reaches the API through its proxy', async ({ page, lif }, testInfo) => {
  const id = await lif.create('Dev Deep');
  const port = 24900 + (Number(new URL(lif.baseURL).port) % 100);
  const vite: ChildProcess = spawn(process.execPath, [VITE, '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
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
    await page.goto(`http://127.0.0.1:${port}/items?item=${id}`);
    await expect(page.getByRole('dialog').getByText('Dev Deep')).toBeVisible();
    expect(await page.evaluate(() => document.baseURI)).toBe(`http://127.0.0.1:${port}/`);
    expect(failed).toEqual([]);
  } finally {
    await stopProcess(vite);
  }
});
