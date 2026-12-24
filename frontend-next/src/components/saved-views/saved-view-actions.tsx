import { useNavigate } from '@tanstack/react-router';
import { Suspense, useState } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { goneNote, goneValues, nameProblem, newViewId } from '@/lib/saved-view-write';
import { queryOf, type SavedView } from '@/lib/saved-views';
import { useConnectionState } from '@/lib/use-items';
import { readPage, withPage } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { currentViews, useOpenView, writeViews } from './store';
import { SavedViewBar } from './saved-view-bar';

const SavedViewNameBox = lazyPart(() => import('./saved-view-name-box').then((m) => m.SavedViewNameBox));

const OFF = { stale: 'Changes are paused until the connection is back.', 'read-only': 'The server refuses changes.', live: null } as const;

/** What a refused write says. */
const refusal = (error: unknown) =>
  (error as Error).name === 'ConflictError'
    ? 'The views changed elsewhere and were loaded again. Save once more to keep your change.'
    : `Could not save the view: ${(error as Error).message}`;

/** After a save or Discard the focus is on the list again: the row with the cursor, else the search. */
function focusList(): void {
  requestAnimationFrame(() =>
    (document.querySelector<HTMLElement>('main :is([role=grid], [role=treegrid]) [tabindex="0"]') ?? document.querySelector<HTMLElement>('main button[aria-label="Search items"]'))?.focus()
  );
}

export interface SavedViewActionsProps {
  /** Phone width. */
  phone: boolean;
  /** No view is open and the list differs from the plain list. */
  unsaved: boolean;
  /** Shows a message of the page, with Undo when there is one. */
  say: (text: string, undo?: () => void) => void;
}

/**
 * Saving the list: "Save" into the open view, a new view under a name, "Discard", and what these say. It loads with the first list
 * that differs, so the first paint does not carry it.
 */
export function SavedViewActions({ phone, unsaved, say }: SavedViewActionsProps) {
  const { search, view, open, changed } = useOpenView();
  const workflow = useWorkflow();
  const off = OFF[useConnectionState()];
  const navigate = useNavigate();
  const [naming, setNaming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Another view: what was typed or said about the one before goes.
  const [shownId, setShownId] = useState(view?.id);
  if (shownId !== view?.id) {
    setShownId(view?.id);
    setNaming(false);
    setProblem(null);
  }

  const query = queryOf(search);
  const gone = changed && view && workflow.ready ? goneValues(view.query, workflow) : [];
  const replaced = (id: string, next: string) => currentViews().map((v) => (v.id === id ? { ...v, query: next } : v));

  const save = async (old: SavedView) => {
    setPending(true);
    setProblem(null);
    try {
      await writeViews(replaced(old.id, query));
      say(`Saved “${old.name}”.`, () => void restore(old, query));
      focusList();
    } catch (error) {
      // The conflict has reloaded the views: the one saved into may be gone, and saving once more cannot reach it.
      if (currentViews().some((v) => v.id === old.id)) setProblem(refusal(error));
      else say(`“${old.name}” was deleted elsewhere. The list keeps its filters.`);
    } finally {
      setPending(false);
    }
  };
  /** Undo of "Save": the old definition comes back, the list stays. A view changed since that Save keeps the newer definition. */
  const restore = async (old: SavedView, written: string) => {
    try {
      const now = currentViews().find((v) => v.id === old.id);
      if (!now) throw new Error('the view is gone.');
      if (now.query !== written) throw new Error('the view was changed elsewhere.');
      await writeViews(replaced(old.id, old.query));
      say(`Restored “${old.name}”.`);
      focusList();
    } catch (error) {
      say(`Could not restore “${old.name}”: ${(error as Error).message}`);
    }
  };
  const saveNew = async (name: string) => {
    const refused = nameProblem(name, currentViews());
    if (refused) return refused;
    const id = newViewId(currentViews());
    setProblem(null);
    try {
      await writeViews([...currentViews(), { id, name, query }]);
    } catch (error) {
      return refusal(error);
    }
    setNaming(false);
    void navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), saved: id }), replace: true });
    say(`Saved the new view “${name}”.`);
    focusList();
  };
  const cancel = () => {
    setNaming(false);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('main [data-opener]')?.focus());
  };

  return (
    <SavedViewBar
      phone={phone}
      changed={changed}
      unsaved={unsaved}
      nameBox={
        naming && (
          <Suspense fallback={null}>
            <SavedViewNameBox label="Name of the new view" off={off} onSubmit={saveNew} onCancel={cancel} />
          </Suspense>
        )
      }
      pending={pending}
      off={off}
      note={problem ?? (gone.length > 0 ? goneNote(gone) : null)}
      onSave={() => view && void save(view)}
      onName={() => setNaming(true)}
      onDiscard={() => {
        if (!view) return;
        setProblem(null);
        open(view);
        focusList();
      }}
    />
  );
}
