// What saving a view checks and says. Apart from lib/saved-views.ts: it loads with the saving part, not with the first paint.
import { CONFIGURED, type Known, type SavedView } from '@/lib/saved-views';
import { searchToView } from '@/lib/view-url';

/** The statuses, types and priorities a query names that the project does not configure, each once. */
export function goneValues(query: string, workflow: Known): string[] {
  const { facets } = searchToView({ view: query });
  const gone = CONFIGURED.flatMap((field) =>
    [...(facets[field]?.include ?? []), ...(facets[field]?.exclude ?? [])].filter((value) => value !== '' && !workflow[field](value).known)
  );
  return [...new Set(gone)];
}

const listed = new Intl.ListFormat('en', { type: 'conjunction' });

/** What the title line says after it took values out of a view. */
export function goneNote(values: readonly string[]): string {
  const names = listed.format(values.map((value) => `“${value}”`));
  return `${names} no longer ${values.length === 1 ? 'exists and was' : 'exist and were'} taken out of this view. Save to repair it.`;
}

/** Why a view cannot take this name (already cut at both ends), by the rules of the server; upper and lower case count as the same. */
export function nameProblem(name: string, views: readonly SavedView[]): string | undefined {
  if (name === '') return 'Enter a name.';
  if ([...name].length > 100) return 'A name has at most 100 characters.';
  const other = views.find((view) => view.name.trim().toLowerCase() === name.toLowerCase());
  return other && `A view named “${other.name}” exists. Choose another name.`;
}

/** A new view ID. Not `crypto.randomUUID`: lif-serve may be reached over plain HTTP, where it does not exist. */
export function newViewId(views: readonly SavedView[]): string {
  const id = `v-${Math.random().toString(36).slice(2, 10)}`;
  return views.some((view) => view.id === id) ? newViewId(views) : id;
}
