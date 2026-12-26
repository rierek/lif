import { useNavigate } from '@tanstack/react-router';
import { Bookmark } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { useBreakpoint } from '@/lib/breakpoints';
import { lazyPart } from '@/lib/lazy-part';
import { withoutGone } from '@/lib/saved-views';
import { readPage, searchToView, viewToSearch, withPage } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { currentViews, tell, useOpenView, useViewKeys } from './store';
import { ViewTitleMenu, type Naming } from './view-title-menu';

// The name box, its note and the sheet of the phone load with their first use.
const SavedViewActions = lazyPart(() => import('./saved-view-actions').then((m) => m.SavedViewActions));
const SavedViewsSheet = lazyPart(() => import('./saved-views-sheet').then((m) => m.SavedViewsSheet));

export interface SavedViewHeaderProps {
  /** The list is narrow: it hides more columns by itself, which the address is written against. */
  narrow: boolean;
  /** What stands at the right end of the title line ("New item"). */
  end?: ReactNode;
}

/**
 * The title line of the items page: the name of the open view (without one "Items") as a button with its menu, which saves and manages
 * the view, and whether the list differs from it. On a phone it also holds the way to the views.
 */
export function SavedViewHeader({ narrow, end }: SavedViewHeaderProps) {
  const phone = useBreakpoint() === 'phone';
  const { views, error, elsewhere, search, savedId, view, changed } = useOpenView();
  const workflow = useWorkflow();
  const navigate = useNavigate();
  useViewKeys();
  const [sheet, setSheet] = useState(false);
  const [sheetAsked, setSheetAsked] = useState(false);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The address moved to another view: what was typed or said about the one before goes. A view that vanished from the list (deleted
  // elsewhere) is no move: a name being typed stays.
  const [shownId, setShownId] = useState(savedId);
  if (shownId !== savedId) {
    setShownId(savedId);
    if (savedId !== null || views?.some((v) => v.id === shownId)) {
      setNaming(null);
      setProblem(null);
    }
  }
  /** A new box starts without what was said about the save before. */
  const openBox = (next: Naming) => {
    setProblem(null);
    setNaming(next);
  };
  // The title stays until the box stands in its place.
  const [boxThere, setBoxThere] = useState(false);
  // Once there, the part with the name box and the note stays: its live region is then heard.
  const [acting, setActing] = useState(false);
  if (!acting && (changed || naming !== null || problem !== null)) setActing(true);
  // While the views load, an address that names one has no name yet: not "Items" first.
  const name = view?.name ?? (savedId !== null && views === null && error === null ? '' : 'Items');

  // The open view as the line last showed it, to tell what a change made elsewhere did to it.
  const seen = useRef({ elsewhere, view });
  useEffect(() => {
    const before = seen.current;
    seen.current = { elsewhere, view };
    if (elsewhere === before.elsewhere || !before.view || before.view.id !== savedId) return;
    const now = currentViews().find((v) => v.id === savedId);
    if (!now) tell(`“${before.view.name}” was deleted elsewhere. The list keeps its filters.`);
    else if (now.query !== before.view.query) tell(`“${now.name}” was changed elsewhere. “Discard changes” loads the new version.`);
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
        // Without the views there is nothing to open; while a name is typed the box stands in place of the button.
        title={views === null || boxThere ? name : <ViewTitleMenu name={name} changed={changed} onName={openBox} onProblem={setProblem} />}
        titleHidden={boxThere}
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
            <Announce>{changed ? 'Changed' : ''}</Announce>
            {acting && (
              <Suspense fallback={null}>
                <SavedViewActions naming={naming} problem={problem} onBox={setBoxThere} onDone={() => setNaming(null)} />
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
