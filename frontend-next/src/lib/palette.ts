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
  const typed = text.trim().toLowerCase();
  const rank = ({ id, title }: Row) => (id.toLowerCase() === typed || id.toLowerCase().endsWith(`-${typed}`) ? 0 : matches(text, title) ? 1 : 2);
  return [...hits].sort((a, b) => rank(a) - rank(b));
}

/** A title short enough to stand in a sentence of a message. */
export const shortTitle = (title: string) => (title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title);
