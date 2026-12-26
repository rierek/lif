import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The Content-Security-Policy of the page (internal/web/embed.go). Every e2e test runs with it; this one uses the parts that load the
// most kinds of source in one page and asks for no violation. It runs in WebKit too (`pnpm test:webkit`), the engine of the iPhone.

type Violation = { directive: string; blocked: string };
type Probe = { __violations: Violation[]; __ran?: boolean };

async function recordViolations(page: Page) {
  await page.addInitScript(() => {
    const probe = window as unknown as Probe;
    probe.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      probe.__violations.push({ directive: e.effectiveDirective, blocked: e.blockedURI })
    );
  });
  return () => page.evaluate(() => (window as unknown as Probe).__violations);
}

const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 41>>stream
BT /F1 24 Tf 20 40 Td (Hello lif) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

test('the list, a diagram, a remote PDF and the editor work under the policy', async ({ app, lif, page }) => {
  const violations = await recordViolations(page);
  await page.route('http://media.example.test/doc.pdf', (route) =>
    route.fulfill({ contentType: 'application/pdf', headers: { 'Access-Control-Allow-Origin': '*' }, body: PDF })
  );
  const id = await lif.create('Rich text', {
    body: '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\n![paper](http://media.example.test/doc.pdf)'
  });
  const answer = page.waitForResponse((r) => r.request().isNavigationRequest());
  await app.goto(`/items?item=${id}`);
  expect((await answer).headers()['content-security-policy']).toContain("script-src 'self' 'sha256-");
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');

  const details = app.items.details();
  await expect(details.locator('svg[id^="fek-mermaid"]')).toBeVisible();
  // The colours of a diagram come from a <style> in its SVG.
  expect(await details.locator('svg[id^="fek-mermaid"] .node rect').first().evaluate((el) => getComputedStyle(el).fill)).not.toBe('rgb(0, 0, 0)');

  await details.getByRole('button', { name: /^Load .* from media\.example\.test$/ }).click();
  await expect(details.locator('canvas').first()).toBeVisible();

  await app.edit.pencil().click();
  await expect(app.edit.form().locator('.cm-content')).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('an event handler in markup does not run', async ({ app, page }) => {
  const violations = await recordViolations(page);
  await app.goto('/items');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.__ran = true">'));
  await expect.poll(violations).toEqual([expect.objectContaining({ directive: 'script-src-attr' })]);
  expect(await page.evaluate(() => (window as unknown as Probe).__ran)).toBeUndefined();
});
