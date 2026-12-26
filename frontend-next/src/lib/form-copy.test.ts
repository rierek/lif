import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reduce } from '@/components/item-editor/editor-host';
import { type NewCopy, readCopy, removeCopy, setProject, writeCopy } from '@/lib/form-copy';

const copy: NewCopy = { patch: { title: 'demo-a' }, prefix: '', added: [], parent: undefined, start: {} };

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    full: false,
    getItem: (key: string) => map.get(key) ?? null,
    setItem(key: string, value: string) {
      if (this.full) throw new DOMException('full', 'QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key: string) => void map.delete(key)
  };
}

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  setProject('demo');
  storage = fakeStorage();
  vi.stubGlobal('document', { baseURI: 'http://host/lif/' });
  vi.stubGlobal('window', { sessionStorage: storage });
});
afterEach(() => vi.unstubAllGlobals());

describe('the copy of a form', () => {
  it('is kept per server path and item', () => {
    writeCopy('new:', copy);
    expect([...storage.map.keys()]).toEqual(['lif.form:1:/lif/:demo:new:']);
    vi.stubGlobal('document', { baseURI: 'http://host/other/' });
    expect(readCopy('new:')).toBeUndefined();
    vi.stubGlobal('document', { baseURI: 'http://host/lif/' });
    setProject('another');
    expect(readCopy('new:')).toBeUndefined();
  });

  it('drops the older copy when the storage is full', () => {
    writeCopy('new:', copy);
    storage.full = true;
    writeCopy('new:', { ...copy, patch: { title: 'demo-b' } });
    expect(readCopy('new:')).toBeUndefined();
  });

  it('ignores and removes what it cannot read', () => {
    for (const value of ['not json', '{"other":true}', 'null', '{"patch":null,"added":[],"prefix":"","start":{}}', '{"patch":{"title":1},"added":[],"prefix":"","start":{}}']) {
      storage.map.set('lif.form:1:/lif/:demo:new:', value);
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
