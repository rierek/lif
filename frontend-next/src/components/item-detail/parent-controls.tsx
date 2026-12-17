import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { disabledText } from '@/components/item-edit/write-notice';
import { useItemWrite } from '@/lib/use-item-write';

// The picker (and the combobox under it) loads when someone first asks to change a parent.
const ParentPicker = lazy(() => import('@/components/item-picker/parent-picker').then((m) => ({ default: m.ParentPicker })));

const BUTTON =
  'rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-70 aria-disabled:no-underline';

/**
 * `Change parent` and `Remove parent` of the open item; a pick or a removal is one write through the item writer.
 * Keyboard focus moves with the person: into the picker when it opens, back to `Change parent` when it closes or the parent goes.
 */
export function ParentControls({ id, parentId }: { id: string; parentId: string | null | undefined }) {
  const write = useItemWrite(id);
  const [picking, setPicking] = useState(false);
  const off = disabledText(write.disabledReason);
  const change = useRef<HTMLButtonElement>(null);
  const giveBack = useRef(false);
  // The picker is gone from the page when it closes; focus returns to the button that opened it.
  useEffect(() => {
    if (!picking && giveBack.current) {
      giveBack.current = false;
      change.current?.focus();
    }
  }, [picking]);
  const close = () => {
    giveBack.current = true;
    setPicking(false);
  };
  // A write that goes off while the picker is open (conflict, stale item): close it; focus lands on Change parent, which names the reason.
  useEffect(() => {
    if (off !== null && picking) close();
  }, [off, picking]);
  // A control that is off stays in the page order and names its reason; it does nothing.
  const guard = (run: () => void) => () => {
    if (off === null) run();
  };
  const props = (label: string) => ({ type: 'button' as const, className: BUTTON, 'aria-disabled': off !== null || undefined, title: off ?? undefined, 'aria-label': off ? `${label}. ${off}` : undefined });

  return (
    <div className="mt-1 grid gap-2">
      {picking ? (
        <>
          <Suspense fallback={<p role="status" className="text-xs text-text-muted">Loading</p>}>
            <ParentPicker
              parentFor={{ items: id }}
              label="New parent"
              exclude={parentId ? [parentId] : undefined}
              autoFocus
              onPick={(parent) => {
                close();
                void write.write({ parent });
              }}
            />
          </Suspense>
          <button type="button" className={`${BUTTON} justify-self-start`} onClick={close}>
            Cancel
          </button>
        </>
      ) : (
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          <button ref={change} {...props('Change parent')} onClick={guard(() => setPicking(true))}>
            Change parent
          </button>
          {parentId && (
            <button {...props('Remove parent')} onClick={guard(() => {
                // This button goes with the parent; keep focus on the one that stays.
                change.current?.focus();
                void write.write({ parent: '' });
              })}>
              Remove parent
            </button>
          )}
        </p>
      )}
    </div>
  );
}
