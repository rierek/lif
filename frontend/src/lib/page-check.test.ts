import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A page is the list of the files it names; the parser and the document are stubbed down to that.
const page = (files: string[]) => ({ querySelectorAll: () => files.map((file) => ({ getAttribute: (name: string) => (name === 'src' ? file : null) })) });

const fetched = vi.fn<() => Promise<Response>>();

async function load(held: string[]) {
  vi.resetModules();
  vi.stubGlobal('document', { ...page(held), baseURI: 'http://lif.test/' });
  vi.stubGlobal('DOMParser', class {
    parseFromString = (text: string) => page(text.split(' '));
  });
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('location', { href: 'http://lif.test/items', reload });
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) });
  // Dynamic: the module keeps its status, so each case loads it anew after `resetModules`.
  return await import('./page-check');
}

vi.mock('react', () => ({
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => void) => effect()
}));

// `sessionStorage` of a tab: it stays over a reload, so it outlives the module.
const stored = new Map<string, string>();
const reload = vi.fn();

beforeEach(() => {
  fetched.mockReset();
  reload.mockReset();
  stored.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('checkPage', () => {
  it('reads a 401 as signed out and a later answer as signed in', async () => {
    const { checkPage, usePageStatus } = await load(['a.js']);
    fetched.mockResolvedValueOnce(new Response('', { status: 401 }));
    await checkPage();
    expect(usePageStatus().signedOut).toBe(true);
    fetched.mockResolvedValueOnce(new Response('a.js'));
    await checkPage();
    expect(usePageStatus().signedOut).toBe(false);
  });

  it('names a newer version only for files the page does not hold', async () => {
    const { checkPage, usePageStatus } = await load(['a.js', 'lazy.css']);
    fetched.mockResolvedValueOnce(new Response('a.js'));
    await checkPage();
    expect(usePageStatus().newer).toBeNull();
    fetched.mockResolvedValueOnce(new Response('b.js'));
    await checkPage();
    expect(usePageStatus().newer).toBe('b.js');
  });

  it('keeps the page as it is when the server does not answer or fails', async () => {
    const { checkPage, usePageStatus } = await load(['a.js']);
    fetched.mockRejectedValueOnce(new TypeError('gone'));
    await checkPage();
    fetched.mockResolvedValueOnce(new Response('b.js', { status: 502 }));
    await checkPage();
    expect(usePageStatus()).toEqual({ signedOut: false, newer: null });
  });

  it('takes a 401 for an answer, so that Reload can show the sign-in page', async () => {
    const { answers } = await load([]);
    fetched.mockResolvedValueOnce(new Response('', { status: 401 }));
    expect(await answers()).toBe(true);
    fetched.mockResolvedValueOnce(new Response('', { status: 502 }));
    expect(await answers()).toBe(false);
  });

  it('asks once more when a check is asked for during one', async () => {
    const { checkPage } = await load(['a.js']);
    fetched.mockImplementation(async () => new Response('a.js'));
    await Promise.all([checkPage(), checkPage(), checkPage()]);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('gives up a check without an answer, so that the next one runs', async () => {
    const { checkPage, usePageStatus } = await load(['a.js']);
    const hangs = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(hangs.signal);
    fetched.mockImplementationOnce((...args: unknown[]) => {
      const { signal } = args[1] as RequestInit;
      return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))));
    });
    const first = checkPage();
    expect(timeout).toHaveBeenCalledWith(10_000);
    hangs.abort();
    await first;
    timeout.mockRestore();
    fetched.mockResolvedValueOnce(new Response('', { status: 401 }));
    await checkPage();
    expect(usePageStatus().signedOut).toBe(true);
  });

  it('reloads a signed-out page once, until a check is answered again', async () => {
    let mod = await load(['a.js']);
    expect(mod.reloadSignedOut()).toBe(true);
    // The page that came back.
    mod = await load(['a.js']);
    expect(mod.reloadSignedOut()).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    fetched.mockResolvedValueOnce(new Response('a.js'));
    await mod.checkPage();
    expect(mod.reloadSignedOut()).toBe(true);
  });

  it('counts typed text outside the item forms until the person gives it up', async () => {
    const { useUnsaved, hasUnsaved, discardUnsaved } = await load([]);
    useUnsaved(false);
    expect(hasUnsaved()).toBe(false);
    useUnsaved(true);
    expect(hasUnsaved()).toBe(true);
    discardUnsaved();
    expect(hasUnsaved()).toBe(false);
  });

  it('reloads a signed-out page brought back from memory, although it reloaded once before', async () => {
    const { checkPage, reloadSignedOut, pageBack } = await load(['a.js']);
    fetched.mockResolvedValueOnce(new Response('', { status: 401 }));
    await checkPage();
    reloadSignedOut();
    reload.mockReset();
    pageBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('asks again on a page brought back that counts as signed in, and clears the reload mark first', async () => {
    const { pageBack, reloadSignedOut } = await load(['a.js']);
    reloadSignedOut();
    fetched.mockRejectedValueOnce(new TypeError('gone'));
    pageBack();
    expect(fetched).toHaveBeenCalledOnce();
    expect(reloadSignedOut()).toBe(true);
  });
});
