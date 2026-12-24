import { useNavigate } from '@tanstack/react-router';
import { Bookmark } from 'lucide-react';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { useBreakpoint } from '@/lib/breakpoints';
import { lazyPart } from '@/lib/lazy-part';
import { queryOf, sameList, withoutGone } from '@/lib/saved-views';
import { readPage, searchToView, viewToSearch, withPage } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { currentViews, useOpenView, useViewKeys } from './store';

// Saving, the sheet of the phone and the message load with their first use.
const SavedViewActions = lazyPart(() => import('./saved-view-actions').then((m) => m.SavedViewActions));
const SavedViewsSheet = lazyPart(() => import('./saved-views-sheet').then((m) => m.SavedViewsSheet));
const Toast = lazyPart(() => import('@/components/ui/toast').then((m) => m.Toast));

/** How long a message stands, as after a delete. */
const SHOWN_MS = 10_000;

interface Message {
  text: string;
  undo?: () => void;
}

export interface SavedViewHeaderProps {
  /** The list is narrow: it hides more columns by itself, which a view is compared by. */
  narrow: boolean;
}

/**
 * The title line of the items page: the name of the open view (without one "Items"), whether the list differs from it, and saving.
 * On a phone it also holds the way to the views.
 */
export function SavedViewHeader({ narrow }: SavedViewHeaderProps) {
  const phone = useBreakpoint() === 'phone';
  const { views, fresh, elsewhere, search, savedId, view, changed } = useOpenView(narrow);
  const workflow = useWorkflow();
  const navigate = useNavigate();
  useViewKeys();
  const [message, setMessage] = useState<Message | null>(null);
  const say = useCallback((text: string, undo?: () => void) => setMessage({ text, undo }), []);
  const [sheet, setSheet] = useState(false);
  const [sheetAsked, setSheetAsked] = useState(false);
  const unsaved = views !== null && savedId === null && !sameList(queryOf(search), '', narrow);
  // Once there, the saving part stays: it holds a name being typed and what it last said.
  const [saving, setSaving] = useState(false);
  if (!saving && (changed || unsaved)) setSaving(true);

  // One Undo per message: the message goes with the press.
  const undo =
    message?.undo &&
    (() => {
      setMessage(null);
      message.undo!();
    });

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [message]);

  // The open view as the line last showed it, to tell what a change made elsewhere did to it.
  const seen = useRef({ elsewhere, view });
  useEffect(() => {
    const before = seen.current;
    seen.current = { elsewhere, view };
    if (elsewhere === before.elsewhere || !before.view || before.view.id !== savedId) return;
    const now = currentViews().find((v) => v.id === savedId);
    if (!now) say(`“${before.view.name}” was deleted elsewhere. The list keeps its filters.`);
    else if (now.query !== before.view.query) say(`“${now.name}” was changed elsewhere. Discard loads the new version.`);
  }, [elsewhere, view, savedId, say]);

  // An address that names no view (deleted, or never there) is the plain list with these filters.
  useEffect(() => {
    if (fresh && views && savedId !== null && !view) void navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), saved: null }), replace: true });
  }, [fresh, views, savedId, view]);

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
        title={view?.name ?? 'Items'}
        keepTitle
        actions={
          <>
            {saving && (
              <Suspense fallback={null}>
                <SavedViewActions phone={phone} narrow={narrow} unsaved={unsaved} say={say} />
              </Suspense>
            )}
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
          </>
        }
      />
      {sheetAsked && (
        <Suspense fallback={null}>
          <SavedViewsSheet open={sheet} onOpenChange={setSheet} />
        </Suspense>
      )}
      {message &&
        createPortal(
          <Suspense fallback={null}>
            <Toast message={message.text} onUndo={undo} onDismiss={() => setMessage(null)} />
          </Suspense>,
          // The message region of the page, which stands before its first message so a screen reader announces it.
          document.getElementById('messages') ?? document.body
        )}
    </>
  );
}
