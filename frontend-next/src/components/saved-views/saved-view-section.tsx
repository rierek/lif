import { loadViews, useOpenView, useViewKeys } from './store';
import { SavedViewList } from './saved-view-list';
import { SavedViewMessage } from './saved-view-message';
import { SavedViewNav } from './saved-view-nav';

export interface SavedViewSectionProps {
  /** The sidebar is closed to icons. */
  collapsed: boolean;
}

/** The saved views in the sidebar, with their data; the digits `1` to `9` open them from every page. */
export function SavedViewSection({ collapsed }: SavedViewSectionProps) {
  const { views, home, error, view } = useOpenView();
  useViewKeys();
  return (
    <>
      <SavedViewMessage />
      <SavedViewNav collapsed={collapsed} current={view !== undefined}>
        <SavedViewList views={views} home={home} currentId={view?.id ?? null} error={error} onRetry={() => void loadViews()} manage={!collapsed} />
      </SavedViewNav>
    </>
  );
}
