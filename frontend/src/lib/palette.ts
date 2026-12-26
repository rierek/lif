import type { Row } from './live-store';

/** How the command palette matches and orders what it finds. Colons do not count, so the names of the TUI work (`set: status`). */

const fold = (text: string) => text.toLowerCase().replaceAll(':', '');
const words = (text: string) => fold(text).split(/\s+/).filter(Boolean);

/** Every typed word occurs in one of the names, in any order. */
export function matches(text: string, ...names: (string | undefined)[]): boolean {
  const have = fold(names.join(' '));
  return words(text).every((word) => have.includes(word));
}

/** Names that begin with the text first, then those with a word that does, then the rest; within each in the given order. */
export function byName<T extends { name: string }>(entries: readonly T[], text: string): T[] {
  const [first = ''] = words(text);
  const rank = ({ name }: T) => (fold(name).startsWith(first) ? 0 : fold(name).includes(` ${first}`) ? 1 : 2);
  return [...entries].sort((a, b) => rank(a) - rank(b));
}

/**
 * The hits of the server search: an item whose ID is the text (with or without its prefix) first, then the items with every typed word
 * in the title, then the rest, each in the order of the server.
 */
export function orderHits(hits: readonly Row[], text: string): Row[] {
  return [...hits].sort((a, b) => hitRank(a, text) - hitRank(b, text));
}

/** 0: the text is the item's ID; 1: the title holds every typed word; 2: a weak hit, found somewhere else in the item. */
export function hitRank({ id, title }: Pick<Row, 'id' | 'title'>, text: string): 0 | 1 | 2 {
  const typed = text.trim().toLowerCase();
  return id.toLowerCase() === typed || id.toLowerCase().endsWith(`-${typed}`) ? 0 : matches(text, title) ? 1 : 2;
}

/** What "add: …" asks for: the type it names (`add:bug`), or `null`, and the title, without the quotes around it. */
export function parseAdd(text: string): { type: string | null; title: string } | null {
  const found = text.trimStart().match(/^add:(\S*)\s*(.*)$/i);
  if (!found) return null;
  const [, type, rest] = found;
  const title = rest!.trim().replace(/^(["'“„])(.*)["'”“]$/, '$2').trim();
  return { type: type || null, title };
}

/** A title short enough to stand in a sentence of a message. */
export const shortTitle = (title: string) => (title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title);
