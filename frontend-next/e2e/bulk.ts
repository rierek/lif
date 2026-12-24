import type { Page } from '@playwright/test';

/** Answers the next `updateItems` write itself with a GraphQL error (the first call only: a later one, such as "Apply again", reaches the server). */
export async function answerBatchOnce(page: Page, extensions: Record<string, unknown>, message = 'etag mismatch') {
  let done = false;
  await page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    async (route) => {
      if (!done && route.request().method() === 'POST' && /UpdateItems/.test(route.request().postData() ?? '')) {
        done = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: null, errors: [{ message, extensions }] })
        });
      } else await route.fallback();
    }
  );
}
