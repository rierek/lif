import { Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ParentPicker, type ParentFor } from '@/components/item-picker/parent-picker';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { FetchIds } from '@/lib/item-ids';

/** The parent the field shows: an item of the store, or one the form creates on Save (`newType` set). */
export interface ParentValue {
  title: string;
  /** The ID of an item that exists; none for a new one. */
  id?: string;
  /** The type of a parent that is created on Save. */
  newType?: string;
}

type ParentFieldProps = {
  /** The parent now, or `null` for none. */
  parent: ParentValue | null;
  /** Why this parent does not fit; it stays, and the reason stands under it. */
  error?: string;
  /** The item (or the type of a new item) the parent is for: the picker lists only items that may hold it. */
  parentFor: ParentFor;
  /** A pick of an existing item. */
  onPick: (id: string) => void;
  /** Remove: no parent. */
  onRemove: () => void;
  /** With this, a typed text that names no item can be picked as a new parent of the first eligible type; the form creates it on Save. */
  onCreate?: (title: string, type: string) => void;
  /** The parent cannot change now: Change and Remove are off. */
  disabled?: boolean;
  /** Replaces the query of the picker (a story answers it). */
  fetchIds?: FetchIds;
};

/**
 * The Parent row of a form: the parent (or "No parent") with Change and Remove (owner pick, parent A). Change turns the row into a search
 * over the items that may hold this one, with create-new; a pick, Cancel or Escape turn it back, and the focus returns to Change.
 */
export function ParentField({ parent, parentFor, onPick, onRemove, onCreate, disabled = false, fetchIds, error }: ParentFieldProps) {
  const errorId = useId();
  const [picking, setPicking] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  const giveBack = useRef(false);
  // The picker leaves the page when it closes; the focus returns to the button that opened it.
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
  // Escape closes the open list first (the combobox), then the search; it never reaches the drawer.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!listOpen) close();
  };
  if (picking && !disabled) {
    return (
      <div className="grid w-full gap-1" onKeyDown={onKeyDown}>
        <ParentPicker
          parentFor={parentFor}
          label="Find parent"
          exclude={parent?.id ? [parent.id] : undefined}
          autoFocus
          fetchIds={fetchIds}
          onOpenChange={setListOpen}
          onPick={(id) => {
            close();
            onPick(id);
          }}
          onCreate={
            onCreate &&
            ((title, type) => {
              close();
              onCreate(title, type);
            })
          }
        />
        <Button appearance="link" size="small" onClick={close} className="justify-self-start pointer-coarse:min-h-11">
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <div className="grid w-full gap-1" data-testid="parent-field">
      {parent ? (
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <Text variant="body">{parent.title}</Text>
          <Text variant="id">{parent.newType ? `new ${parent.newType}, created on Save` : parent.id}</Text>
        </span>
      ) : (
        <Text variant="description">No parent</Text>
      )}
      {error && (
        <Text variant="meta" tone="danger" id={errorId}>
          {error}
        </Text>
      )}
      <span className="flex items-center gap-3">
        <Button ref={change} aria-describedby={error ? errorId : undefined} icon={parent ? undefined : Plus} appearance="outline" size="small" label={parent ? 'Change parent' : undefined} disabled={disabled} onClick={() => setPicking(true)}>
          {parent ? 'Change' : 'Set parent'}
        </Button>
        {parent && (
          <Button
            appearance="outline"
            size="small"
            label="Remove parent"
            disabled={disabled}
            onClick={() => {
              // This button goes with the parent; the focus stays on the one that stays.
              change.current?.focus();
              onRemove();
            }}
          >
            Remove
          </Button>
        )}
      </span>
    </div>
  );
}
