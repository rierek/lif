import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reduce } from '@/components/item-editor/editor-host';
import { askSignOut, foundSignedOut, lostSignOut, markSignedOut, type NewCopy, readCopy, removeCopy, setProject, signOutLost, writeCopy } from '@/lib/form-copy';

const copy: NewCopy = { patch: { title: 'demo-a' }, prefix: '', added: [], parent: undefined, start: {} };

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    full: false,
    getItem: (key: string) => map.get(key) ?? null,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    setItem(key: string, value: string) {
      if (this.full) throw new DOMException('full', 'QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key: string) => void map.delete(key)
  };
}

let storage: ReturnType<typeof fakeStorage>;
let local: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  setProject('');
  storage = fakeStorage();
  local = fakeStorage();
  vi.stubGlobal('document', { baseURI: 'http://host/lif/' });
  vi.stubGlobal('window', { sessionStorage: storage, localStorage: local });
});
afterEach(() => vi.unstubAllGlobals());

describe('a "Sign out" that the server has not refused', () => {
  const marked = () => {
    local.map.clear();
    foundSignedOut();
    return local.map.has('lif.form:signed-out:/lif/');
  };

  it('is marked by a later 401, and ends with a good answer to a question asked after it was lost', () => {
    askSignOut(true);
    const early = lostSignOut();
    early();
    expect(marked()).toBe(true);
    signOutLost();
    early();
    expect(marked()).toBe(true);
    const settle = lostSignOut();
    // Asked for again meanwhile: that answer says nothing of the new request.
    askSignOut(true);
    settle();
    expect(marked()).toBe(true);
    signOutLost();
    lostSignOut()();
    expect(marked()).toBe(false);
  });
});

describe('the copy of a form', () => {
  it('is kept per server path and item', () => {
    writeCopy('new:', copy);
    expect([...storage.map.keys()]).toEqual(['lif.form:1:/lif/:new:']);
    vi.stubGlobal('document', { baseURI: 'http://host/other/' });
    expect(readCopy('new:')).toBeUndefined();
  });

  it('is hidden, not removed, only when both project names are known and differ', () => {
    setProject('one');
    writeCopy('new:', copy);
    setProject('two');
    expect(readCopy('new:')).toBeUndefined();
    setProject('');
    expect(readCopy('new:')).toMatchObject({ patch: copy.patch });
    writeCopy('new:', copy);
    setProject('two');
    expect(readCopy('new:')).toMatchObject({ patch: copy.patch });
  });

  it('goes with a sign-out after its page was loaded, which then keeps nothing; another path stays', () => {
    writeCopy('new:', copy);
    storage.map.set('lif.form:1:/other/:new:', storage.map.get('lif.form:1:/lif/:new:')!);
    local.map.set('lif.form:signed-out:/lif/', String(Date.now()));
    expect(readCopy('new:')).toBeUndefined();
    expect(writeCopy('new:', copy)).toBe(false);
    expect([...storage.map.keys()]).toEqual(['lif.form:1:/other/:new:']);
    vi.stubGlobal('document', { baseURI: 'http://host/other/' });
    expect(readCopy('new:')).toMatchObject({ patch: copy.patch });
    markSignedOut();
    expect(storage.map.size).toBe(0);
  });

  it('is written again by a page loaded after the sign-out', () => {
    local.map.set('lif.form:signed-out:/lif/', String(performance.timeOrigin - 1));
    expect(writeCopy('new:', copy)).toBe(true);
    expect(readCopy('new:')).toMatchObject({ patch: copy.patch });
  });

  it('drops the older copy when the storage is full', () => {
    writeCopy('new:', copy);
    storage.full = true;
    writeCopy('new:', { ...copy, patch: { title: 'demo-b' } });
    expect(readCopy('new:')).toBeUndefined();
  });

  it('ignores and removes what it cannot read', () => {
    for (const value of ['not json', '{"other":true}', 'null', '{"patch":null,"added":[],"prefix":"","start":{}}', '{"patch":{"title":1},"added":[],"prefix":"","start":{}}']) {
      storage.map.set('lif.form:1:/lif/:new:', value);
      expect(readCopy('new:')).toBeUndefined();
      expect(storage.map.size).toBe(0);
    }
  });

  it('throws nothing where storage is blocked', () => {
    vi.stubGlobal('window', {
      get sessionStorage(): never {
        throw new DOMException('blocked', 'SecurityError');
      }
    });
    writeCopy('new:', copy);
    removeCopy('new:');
    expect(readCopy('new:')).toBeUndefined();
  });
});

describe('restored text', () => {
  const restored = { type: 'restored', base: { body: 'one', etag: 'e1' }, draft: 'one and more', conflict: false } as const;
  const server = (body: string, etag: string) => ({ type: 'server', item: { body, etag }, rowEtag: etag }) as const;

  it('meets the server version whether it arrives before or after it', () => {
    const after = reduce(reduce(null, restored), server('two', 'e2'));
    const before = reduce(reduce(null, server('two', 'e2')), restored);
    for (const state of [after, before]) expect(state).toMatchObject({ draft: 'one and more', conflict: true, base: { body: 'two', etag: 'e2' } });
  });

  it('keeps a conflict that stood when the page ended', () => {
    const met = { ...restored, base: { body: 'two', etag: 'e2' }, conflict: true };
    for (const state of [reduce(reduce(null, met), server('two', 'e2')), reduce(reduce(null, server('two', 'e2')), met)]) expect(state).toMatchObject({ draft: 'one and more', conflict: true });
  });

  it('is no conflict over the version it was typed on', () => {
    expect(reduce(reduce(null, server('one', 'e1')), restored)).toMatchObject({ draft: 'one and more', conflict: false });
  });
});
