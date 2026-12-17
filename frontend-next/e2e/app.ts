import { test as lifTest } from './fixtures';
import { App } from './pages';
import { PREFIX, startStrippingProxy } from './proxy';

/** A test with `app`: the page objects of lif-serve behind a proxy that mounts it under /lif, as a real deployment does. */
export const test = lifTest.extend<{ app: App }>({
  app: async ({ lif, page }, use) => {
    const proxy = await startStrippingProxy(Number(new URL(lif.baseURL).port));
    await use(new App(page, `http://127.0.0.1:${proxy.port}${PREFIX}`));
    await proxy.close();
  }
});

export { expect } from './fixtures';
