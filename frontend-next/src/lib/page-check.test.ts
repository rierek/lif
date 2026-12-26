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
  // Dynamic: the module keeps its status, so each case loads it anew after `resetModules`.
  return await import('./page-check');
}

vi.mock('react', () => ({ useSyncExternalStore: (_: unknown, read: () => unknown) => read() }));

beforeEach(() => fetched.mockReset());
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
    vi.stubGlobal('location', { href: 'http://lif.test/items' });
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
});
