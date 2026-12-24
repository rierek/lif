import type { MarkdownAutoLink } from '@/components/markdown/markdown';
import type { MarkdownLinkOption } from '@/components/markdown-editor/markdown-link';
import type { Row } from '@/lib/live-store';

/** A token that may be an item ID: word parts joined by hyphens. Only a token that is a row of the store becomes a link (D91). */
export const refPattern = /\b[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)+\b/g;

/** The distinct tokens of a text that may be item IDs, each also without the `_` around it: `_ID_` and `__ID__` are the ID in emphasis. */
export const refTokens = (source: string): string[] => [...new Set((source.match(refPattern) ?? []).flatMap((token) => [token, token.replace(/^_+|_+$/g, '')]))];

/** The link of a token: the address of the item it is the ID of, with the item's title; `undefined` for any other token and for the open item. */
export function refLink(rows: ReadonlyMap<string, Pick<Row, 'title'>>, nav: { href: (id: string) => string }, selfId: string): MarkdownAutoLink['link'] {
  return (token) => {
    const row = token === selfId ? undefined : rows.get(token);
    return row && { href: nav.href(token), title: row.title };
  };
}

/** The most recently updated items the link list shows before a person types. */
const RECENT = 20;
/** The most hits of a query. */
const HITS = 50;

const option = (row: Row): MarkdownLinkOption => ({ label: row.title, detail: `${row.id} · ${row.status}`, insert: row.id });
const newestFirst = (a: Row, b: Row) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * The items the link list of the editor offers for `query`, without the open one. Without a query the most recently updated; else those
 * whose ID or title holds every term, in any case: the ID as typed first, then IDs that begin with it, titles that begin with it, titles
 * with a word that begins with it, the rest; within each the newest first.
 */
export function searchItems(rows: Iterable<Row>, query: string, selfId: string): MarkdownLinkOption[] {
  const text = query.trim().toLowerCase();
  const others = [...rows].filter((row) => row.id !== selfId);
  if (!text) return others.sort(newestFirst).slice(0, RECENT).map(option);
  const terms = text.split(/\s+/);
  // The query where a word begins: at the start or after anything that is no letter and no digit.
  const wordStart = new RegExp(`(?<![\\p{L}\\p{N}])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
  const hits: { row: Row; rank: number }[] = [];
  for (const row of others) {
    const id = row.id.toLowerCase();
    const title = row.title.toLowerCase();
    if (!terms.every((term) => id.includes(term) || title.includes(term))) continue;
    const rank = id === text ? 0 : id.startsWith(text) ? 1 : title.startsWith(text) ? 2 : wordStart.test(title) ? 3 : 4;
    hits.push({ row, rank });
  }
  return hits
    .sort((a, b) => a.rank - b.rank || newestFirst(a.row, b.row))
    .slice(0, HITS)
    .map((hit) => option(hit.row));
}
