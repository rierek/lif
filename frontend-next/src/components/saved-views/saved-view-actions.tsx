import { useNavigate } from '@tanstack/react-router';
import { Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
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
  /** The box stands, or is gone again. */
  onBox: (there: boolean) => void;
}

/** Tells that what loads beside it in the same boundary is on screen. */
function Shown({ onShown }: { onShown: (shown: boolean) => void }) {
  useLayoutEffect(() => {
    onShown(true);
    return () => onShown(false);
  }, [onShown]);
  return null;
}

/**
 * What the title line holds beside the title: the name box in its place, and the line under it (a refusal, values taken out of the
 * view). It loads with the first of them, so the first paint does not carry it.
 */
export function SavedViewActions({ naming, problem, onDone, onBox }: SavedViewActionsProps) {
  const { views, search, view, changed } = useOpenView();
  const workflow = useWorkflow();
  const off = OFF[useConnectionState()];
  const navigate = useNavigate();
  // The live region stands empty once, so what it then holds is announced.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const gone = changed && view && workflow.ready ? goneValues(view.query, workflow) : [];
    // The view as listed, as the sidebar box takes it; one deleted elsewhere meanwhile stands on as it was when the box opened.
  const listed = naming && naming !== 'new' ? views?.find((v) => v.id === naming.view.id) : undefined;
  const renamed = naming && naming !== 'new' ? (listed ?? naming.view) : null;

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
    // The title is back before it gets the focus: after a write React would draw it later, at times after the next frame.
    flushSync(onDone);
    focusTitle();
  };

  const rename = async (name: string) => {
    if (naming === null || naming === 'new' || !renamed) return;
    const restored = name !== renamed.name && !currentViews().some((v) => v.id === renamed.id);
    const refused = await renameView(renamed, name, naming.at);
    if (refused !== undefined) return refused;
    // It was deleted elsewhere and is back under this name: open it again and say so, or the save looks lost.
    if (restored) {
      void navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), saved: renamed.id }), replace: true });
      say(`Saved “${name}”.`);
    }
    cancel();
  };

  return (
    <>
      {naming && (
        // In place of the title, which is out of sight meanwhile; narrow, "New item" goes below.
        <div className="-order-2 flex min-w-0 flex-1 @max-[32rem]:basis-full">
          <Suspense fallback={null}>
            {renamed ? (
              <SavedViewNameBox label={`New name of “${renamed.name}”`} initial={renamed.name} off={off} onSubmit={rename} onCancel={cancel} />
            ) : (
              <SavedViewNameBox label="Name of the new view" action="Save new view" off={off} onSubmit={saveNew} onCancel={cancel} />
            )}
            <Shown onShown={onBox} />
          </Suspense>
        </div>
      )}
      <span role="status" className={problem !== null || gone.length > 0 ? 'order-3 basis-full' : 'sr-only'}>
        {ready &&
          (problem !== null ? (
            <Text variant="body" tone="danger">
              {problem}
            </Text>
          ) : (
            gone.length > 0 && <Text variant="meta">{goneNote(gone)}</Text>
          ))}
      </span>
    </>
  );
}
