import { useNavigate } from '@tanstack/react-router';
import { Bookmark } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { useBreakpoint } from '@/lib/breakpoints';
import { lazyPart } from '@/lib/lazy-part';
import { queryOf, sameList, withoutGone } from '@/lib/saved-views';
import { readPage, searchToView, viewToSearch, withPage } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { currentViews, tell, useOpenView, useViewKeys } from './store';

// Saving and the sheet of the phone load with their first use.
const SavedViewActions = lazyPart(() => import('./saved-view-actions').then((m) => m.SavedViewActions));
const SavedViewsSheet = lazyPart(() => import('./saved-views-sheet').then((m) => m.SavedViewsSheet));

export interface SavedViewHeaderProps {
  /** The list is narrow: it hides more columns by itself, which the address is written against. */
  narrow: boolean;
  /** What stands at the right end of the title line ("New item"). */
  end?: ReactNode;
}

/**
 * The title line of the items page: the name of the open view (without one "Items"), whether the list differs from it, and saving.
 * On a phone it also holds the way to the views.
 */
export function SavedViewHeader({ narrow, end }: SavedViewHeaderProps) {
  const phone = useBreakpoint() === 'phone';
  const { views, error, elsewhere, search, savedId, view, changed } = useOpenView();
  const workflow = useWorkflow();
  const navigate = useNavigate();
  useViewKeys();
  const [sheet, setSheet] = useState(false);
  const [sheetAsked, setSheetAsked] = useState(false);
  const unsaved = views !== null && savedId === null && !sameList(queryOf(search), '');
  // Once there, the saving part stays: it holds a name being typed and what it last said.
  const [saving, setSaving] = useState(false);
  if (!saving && (changed || unsaved)) setSaving(true);

  // The open view as the line last showed it, to tell what a change made elsewhere did to it.
  const seen = useRef({ elsewhere, view });
  useEffect(() => {
    const before = seen.current;
    seen.current = { elsewhere, view };
    if (elsewhere === before.elsewhere || !before.view || before.view.id !== savedId) return;
    const now = currentViews().find((v) => v.id === savedId);
    if (!now) tell(`“${before.view.name}” was deleted elsewhere. The list keeps its filters.`);
    else if (now.query !== before.view.query) tell(`“${now.name}” was changed elsewhere. Discard loads the new version.`);
  }, [elsewhere, view, savedId]);

  // An address that names no view (deleted, or never there) is the plain list with these filters.
  useEffect(() => {
    if (views && savedId !== null && !view) void navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), saved: null }), replace: true });
  }, [views, savedId, view]);

  // A status, type or priority the project no longer has leaves the list; the view then shows as changed, and Save repairs it.
  useEffect(() => {
    if (!view || !workflow.ready) return;
    const state = searchToView(search, narrow);
    const kept = withoutGone(state, workflow);
    if (kept === state) return;
    void navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(kept, narrow, prev), readPage(prev)), item: prev.item }), replace: true });
  }, [view, workflow, search.view, narrow]);

  return (
    <>
      <PageHeader
        // While the views load, an address that names one has no name yet: not "Items" first.
        title={view?.name ?? (savedId !== null && views === null && error === null ? '' : 'Items')}
        keepTitle
        end={end}
        actions={
          <>
            {phone && (
              <Button
                appearance="outline"
                icon={Bookmark}
                aria-haspopup="dialog"
                onClick={() => {
                  setSheetAsked(true);
                  setSheet(true);
                }}
              >
                Views
              </Button>
            )}
            {saving && (
              <Suspense fallback={null}>
                <SavedViewActions phone={phone} unsaved={unsaved} />
              </Suspense>
            )}
          </>
        }
      />
      {sheetAsked && (
        <Suspense fallback={null}>
          <SavedViewsSheet open={sheet} onOpenChange={setSheet} />
        </Suspense>
      )}
    </>
  );
}
