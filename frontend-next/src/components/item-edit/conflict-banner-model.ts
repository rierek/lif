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
  body: 'Description'
};

const toDifference = ({ field, disk, pending }: Difference) => ({ key: field, label: FIELD_LABELS[field] ?? field, disk, pending });

/** The banner of a writer view, or `null` when the view is no conflict. `Show differences` needs no action of the writer. */
export function conflictBannerProps(
  view: WriteView,
  actions: { keepMine: () => void; reload: () => void },
  /** The changes the writer cannot list: the extra keys. */
  more: readonly ConflictDifference[] = []
): ConflictBannerProps | null {
  if (view.state !== 'conflict') return null;
  return {
    texts: CONFLICT_TEXTS,
    differences: [...view.differences.map(toDifference), ...more],
    onReload: actions.reload,
    onShowDifferences: () => undefined,
    onKeepMine: actions.keepMine
  };
}
