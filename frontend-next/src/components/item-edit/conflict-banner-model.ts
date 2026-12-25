import type { Difference, WriteView } from '@/lib/item-write';

/** One changed field: a label to show, the value on disk and the value the person wants. */
export interface ConflictDifference {
  key: string;
  label: string;
  disk: string;
  pending: string;
}

export interface ConflictBannerTexts {
  headline: string;
  detail: string;
  reload: string;
  showDifferences: string;
  hideDifferences: string;
  keepMine: string;
  disk: string;
  pending: string;
  /** Said under a value the difference view cut. */
  cut: string;
  loading: string;
}

/** The banner view's props: texts, differences and the three actions, no draft, no etag, no field. */
export interface ConflictBannerProps {
  texts: ConflictBannerTexts;
  differences: readonly ConflictDifference[];
  onReload: () => void;
  onShowDifferences: () => void;
  onKeepMine: () => void;
  /** Keep mine is off: the text on disk it would overwrite is not loaded yet. */
  keepMineOff?: boolean;
}

export const CONFLICT_TEXTS: ConflictBannerTexts = {
  headline: 'This item changed on disk since you opened it.',
  detail: 'Your change is not saved yet.',
  reload: 'Reload',
  showDifferences: 'Show differences',
  hideDifferences: 'Hide differences',
  keepMine: 'Keep mine',
  disk: 'On disk',
  pending: 'Yours',
  cut: 'The text is cut here; the rest is not compared.',
  loading: 'Loading the differences'
};

/** The banner over the edit form: whose text each button keeps. */
export const FORM_CONFLICT_TEXTS: ConflictBannerTexts = {
  ...CONFLICT_TEXTS,
  detail: 'Reload drops your changes and shows the version on disk. Keep mine saves yours over the fields you changed; a changed description replaces the whole text.'
};

/** The labels of the fields the writer names; a field the table lacks shows under its own name. */
export const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  status: 'Status',
  type: 'Type',
  priority: 'Priority',
  tags: 'Tags',
  addTags: 'Add tags',
  removeTags: 'Remove tags',
  parent: 'Parent',
  blocking: 'Blocking',
  'blocked by': 'Blocked by',
  body: 'Description'
};

/** The fields whose values are item IDs. */
const LINK_FIELDS = new Set(['parent', 'blocking', 'blocked by']);

const toDifference =
  (titleOf: (id: string) => string) =>
  ({ field, disk, pending }: Difference) => {
    const show = (value: string) => (LINK_FIELDS.has(field) && value ? value.split(', ').map(titleOf).join(', ') : value);
    return { key: field, label: FIELD_LABELS[field] ?? field, disk: show(disk), pending: show(pending) };
  };

/** The banner of a writer view, or `null` when the view is no conflict. `Show differences` needs no action of the writer. */
export function conflictBannerProps(
  view: WriteView,
  actions: { keepMine: () => void; reload: () => void },
  /** The changes the writer cannot list: the extra keys and the description. */
  more: readonly ConflictDifference[] = [],
  /** The edit form: whether its description is in conflict, and Keep mine while the text on disk loads. */
  form?: { conflict: boolean; keepMineOff: boolean },
  /** The title of a linked item, its ID when the store has none. */
  titleOf: (id: string) => string = (id) => id
): ConflictBannerProps | null {
  if (view.state !== 'conflict' && !form?.conflict) return null;
  return {
    texts: form ? FORM_CONFLICT_TEXTS : CONFLICT_TEXTS,
    keepMineOff: form?.keepMineOff,
    differences: [...(view.state === 'conflict' ? view.differences.map(toDifference(titleOf)) : []), ...more],
    onReload: actions.reload,
    onShowDifferences: () => undefined,
    onKeepMine: actions.keepMine
  };
}
