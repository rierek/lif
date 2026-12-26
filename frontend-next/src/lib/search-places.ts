// Where the search of a list looks (beans-6j62). Pure, so the address, the server filter and every text say it the same way.
import type { ItemFilter, SearchField } from '@/graphql/generated';

/** `title` is title, ID and file name; `body` the description; `meta` tags and extra fields. */
export const SEARCH_PLACES = ['title', 'body', 'meta'] as const;
export type SearchPlace = (typeof SEARCH_PLACES)[number];

/** The name of each place as its box says it. */
export const PLACE_NAMES: Record<SearchPlace, string> = { title: 'Title and ID', body: 'Description', meta: 'Tags and extra fields' };

const SHORT: Record<SearchPlace, string> = { title: 'title', body: 'description', meta: 'fields' };
const MANY: Record<SearchPlace, string> = { title: 'titles', body: 'descriptions', meta: 'fields' };
/** Where the server looks without a choice (`ItemFilter.searchIn`). */
const USUAL: readonly SearchPlace[] = ['title', 'body'];

/**
 * A choice as a view holds it: the known places, each once, in one order. The usual two, and nothing known, are no choice (`[]`), so
 * equal choices give one address and an address without the parameter is the usual search.
 */
export function searchChoice(values: readonly string[]): SearchPlace[] {
  const picked = SEARCH_PLACES.filter((place) => values.includes(place));
  return picked.length === 0 || picked.join() === USUAL.join() ? [] : picked;
}

/** The places a choice looks in. */
export const placesOf = (choice: readonly SearchPlace[]): readonly SearchPlace[] => (choice.length > 0 ? choice : USUAL);

export const isEverywhere = (choice: readonly SearchPlace[]): boolean => choice.length === SEARCH_PLACES.length;

/** "title, description", or "everywhere". */
export const placeWords = (choice: readonly SearchPlace[]): string =>
  isEverywhere(choice) ? 'everywhere' : placesOf(choice).map((place) => SHORT[place]).join(', ');

/** "in title, description", or "everywhere". */
export const inPlaces = (choice: readonly SearchPlace[]): string => (isEverywhere(choice) ? placeWords(choice) : `in ${placeWords(choice)}`);

/** What the empty search field says for a choice: "Search titles…"; `undefined` for the usual places, where the field keeps its name. */
export function searchHint(choice: readonly SearchPlace[]): string | undefined {
  if (choice.length === 0) return undefined;
  if (isEverywhere(choice)) return 'Search everywhere…';
  if (choice.join() === 'meta') return 'Search tags and fields…';
  return `Search ${choice.map((place) => MANY[place]).join(' and ')}…`;
}

/** The server filter of a search text in the chosen places. */
export const searchFilter = (search: string, choice: readonly SearchPlace[]): ItemFilter => ({
  search,
  ...(choice.length > 0 && { searchIn: choice.map((place) => place.toUpperCase() as SearchField) })
});
