import { useNavigate } from '@tanstack/react-router';
import { Suspense, useEffect, useState } from 'react';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import { goneNote, goneValues, nameProblem, newViewId } from '@/lib/saved-view-write';
import { queryOf } from '@/lib/saved-views';
import { useConnectionState } from '@/lib/use-items';
import { readPage, withPage } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { focusList, focusTitle, renameView } from './manage';
import { currentViews, say, useOpenView } from './store';
import type { Naming } from './view-title-menu';
import { OFF, refusal, writeViews } from './write';

const SavedViewNameBox = lazyPart(() => import('./saved-view-name-box').then((m) => m.SavedViewNameBox));

export interface SavedViewActionsProps {
  /** What the name box is for; `null`: no box. */
  naming: Naming | null;
  /** A refused save. */
  problem: string | null;
  /** The box is done: saved or cancelled. */
  onDone: () => void;
}

/**
 * What the title line holds beside the title: the name box in its place, and the line under it (a refusal, values taken out of the
 * view). It loads with the first of them, so the first paint does not carry it.
 */
export function SavedViewActions({ naming, problem, onDone }: SavedViewActionsProps) {
  const { search, view, changed } = useOpenView();
  const workflow = useWorkflow();
  const off = OFF[useConnectionState()];
  const navigate = useNavigate();
  // The live region stands empty once, so what it then holds is announced.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const gone = changed && view && workflow.ready ? goneValues(view.query, workflow) : [];
  const note = problem ?? (gone.length > 0 ? goneNote(gone) : null);

  const saveNew = async (name: string) => {
    const refused = nameProblem(name, currentViews());
    if (refused) return refused;
    const id = newViewId(currentViews());
    try {
      await writeViews((set) => ({ views: [...set.views, { id, name, query: queryOf(search) }], home: set.home }));
    } catch (error) {
      return refusal(error);
    }
    onDone();
    void navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), saved: id }), replace: true });
    say(`Saved the new view “${name}”.`);
    focusList();
  };
  const cancel = () => {
    onDone();
    focusTitle();
  };

  return (
    <>
      {naming && (
        // In place of the title, which is out of sight meanwhile; narrow, "New item" goes below.
        <div className="-order-2 flex min-w-0 flex-1 @max-[32rem]:basis-full">
          <Suspense fallback={null}>
            {naming === 'new' ? (
              <SavedViewNameBox label="Name of the new view" action="Save new view" off={off} onSubmit={saveNew} onCancel={cancel} />
            ) : (
              <SavedViewNameBox
                label={`New name of “${naming.view.name}”`}
                initial={naming.view.name}
                off={off}
                onSubmit={async (name) => {
                  const refused = await renameView(naming.view, name, naming.at);
                  if (refused === undefined) cancel();
                  return refused;
                }}
                onCancel={cancel}
              />
            )}
          </Suspense>
        </div>
      )}
      <span role="status" className={note ? 'order-3 basis-full' : 'sr-only'}>
        {ready && note && <Text variant="meta">{note}</Text>}
      </span>
    </>
  );
}
