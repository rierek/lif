import type { Difference, WriteView } from '@/lib/item-write';
import type { ConflictBannerProps, ConflictBannerTexts } from './conflict-banner';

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
  actions: { keepMine: () => void; reload: () => void }
): ConflictBannerProps | null {
  if (view.state !== 'conflict') return null;
  return {
    texts: CONFLICT_TEXTS,
    differences: view.differences.map(toDifference),
    onReload: actions.reload,
    onShowDifferences: () => undefined,
    onKeepMine: actions.keepMine
  };
}
