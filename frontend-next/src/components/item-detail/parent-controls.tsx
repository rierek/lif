import { lazy, Suspense, useState } from 'react';
import { disabledText } from '@/components/item-edit/write-notice';
import { useItemWrite } from '@/lib/use-item-write';

// The picker (and the combobox under it) loads when someone first asks to change a parent.
const ParentPicker = lazy(() => import('@/components/item-picker/parent-picker').then((m) => ({ default: m.ParentPicker })));

const BUTTON =
  'rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-70 aria-disabled:no-underline';

/** `Change parent` and `Remove parent` of the open item; a pick or a removal is one write through the item writer. */
export function ParentControls({ id, parentId }: { id: string; parentId: string | null | undefined }) {
  const write = useItemWrite(id);
  const [picking, setPicking] = useState(false);
  const off = disabledText(write.disabledReason);
  // A control that is off stays in the page order and names its reason; it does nothing.
  const guard = (run: () => void) => () => {
    if (off === null) run();
  };
  const props = (label: string) => ({ type: 'button' as const, className: BUTTON, 'aria-disabled': off !== null || undefined, title: off ?? undefined, 'aria-label': off ? `${label}. ${off}` : undefined });

  return (
    <div className="mt-1 grid gap-2">
      {picking && off === null ? (
        <>
          <Suspense fallback={<p role="status" className="text-xs text-text-muted">Loading</p>}>
            <ParentPicker
              parentFor={{ items: id }}
              label="New parent"
              exclude={parentId ? [parentId] : undefined}
              onPick={(parent) => {
                setPicking(false);
                void write.write({ parent });
              }}
            />
          </Suspense>
          <button type="button" className={`${BUTTON} justify-self-start`} onClick={() => setPicking(false)}>
            Cancel
          </button>
        </>
      ) : (
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          <button {...props('Change parent')} onClick={guard(() => setPicking(true))}>
            Change parent
          </button>
          {parentId && (
            <button {...props('Remove parent')} onClick={guard(() => void write.write({ parent: '' }))}>
              Remove parent
            </button>
          )}
        </p>
      )}
    </div>
  );
}
