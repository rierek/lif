import { describe, expect, it } from 'vitest';
import type { Row } from './live-store';
import { refLink, refPattern, refTokens, searchItems } from './item-refs';

const row = (id: string, title: string, updatedAt = '2026-01-01T00:00:00Z'): Row => ({
  id,
  title,
  updatedAt,
  slug: null,
  status: 'todo',
  type: 'task',
  priority: 'normal',
  tags: [],
  createdAt: '2026-01-01T00:00:00Z',
  order: '',
  etag: '1',
  parentId: null,
  blockingIds: [],
  blockedByIds: [],
  archived: false
});
const byId = (...rows: Row[]) => new Map(rows.map((r) => [r.id, r]));

describe('refLink', () => {
  const link = refLink(byId(row('beans-q9hn', 'Parse the body'), row('beans-self', 'The open one')), { href: (id) => `/items?item=${id}` }, 'beans-self');
  const linked = (text: string) => (text.match(refPattern) ?? []).filter((token) => link(token));

  it('links a known ID with its address and title', () => {
    expect(linked('see beans-q9hn.')).toEqual(['beans-q9hn']);
    expect(link('beans-q9hn')).toEqual({ href: '/items?item=beans-q9hn', title: 'Parse the body' });
  });

  it('leaves an unknown ID, a word like an ID, a longer token and the open item as text', () => {
    expect(linked('beans-zzzz beans-fork xbeans-q9hn beans-q9hn-next beans-self')).toEqual([]);
  });
});

describe('refTokens', () => {
  it('holds an ID that stands in emphasis, also when it stands nowhere else', () => {
    expect(refTokens('_beans-q9hn_')).toContain('beans-q9hn');
    expect(refTokens('__beans-q9hn__')).toContain('beans-q9hn');
    expect(refTokens('beans-q9hn beans-q9hn')).toEqual(['beans-q9hn']);
  });
});

describe('searchItems', () => {
  const rows = [
    row('it-api', 'Nothing here', '2026-01-01T00:00:00Z'),
    row('it-api-2', 'Second', '2026-01-02T00:00:00Z'),
    row('it-1', 'it-api in front', '2026-01-03T00:00:00Z'),
    row('it-2', 'The (it-api) word', '2026-01-04T00:00:00Z'),
    row('it-3', 'Rabbit-api rest', '2026-01-05T00:00:00Z'),
    row('it-4', 'Unrelated', '2026-01-06T00:00:00Z')
  ];
  const inserted = (query: string, selfId = 'none') => searchItems(rows, query, selfId).map((o) => o.insert);

  it('ranks ID equal, ID prefix, title prefix, word start, then the rest', () => {
    expect(inserted('IT-API')).toEqual(['it-api', 'it-api-2', 'it-1', 'it-2', 'it-3']);
  });

  it('wants every term in the ID or the title, and takes the newest first within a rank', () => {
    expect(inserted('api it')).toEqual(['it-3', 'it-2', 'it-1', 'it-api-2', 'it-api']);
    expect(inserted('api missing')).toEqual([]);
  });

  it('leaves the open item out', () => {
    expect(inserted('it-api', 'it-api')).not.toContain('it-api');
    expect(inserted('', 'it-4')).not.toContain('it-4');
  });

  it('names title, ID and status', () => {
    expect(searchItems(rows, 'unrelated', 'none')).toEqual([{ label: 'Unrelated', detail: 'it-4 · todo', insert: 'it-4' }]);
  });

  it('offers the 20 most recently updated items without a query, and at most 50 hits', () => {
    const many = Array.from({ length: 60 }, (_, n) => row(`n-${n}`, 'Same', `2026-02-01T00:00:${String(n).padStart(2, '0')}Z`));
    expect(searchItems(many, '  ', 'n-59').map((o) => o.insert)).toEqual(Array.from({ length: 20 }, (_, n) => `n-${58 - n}`));
    expect(searchItems(many, 'same', 'none')).toHaveLength(50);
  });
});
