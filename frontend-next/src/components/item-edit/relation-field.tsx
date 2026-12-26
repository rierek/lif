import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ItemPicker } from '@/components/item-picker/item-picker';
import { StatusLabel } from '@/components/item/status-label';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { List } from '@/components/ui/list';
import { Text } from '@/components/ui/text';
import type { FetchIds } from '@/lib/item-ids';
import type { RelationEntry } from './relation-model';

export type RelationFieldProps = {
  /** The name of the link list: "Blocked by" or "Blocking". */
  label: string;
  /** The linked items with the changes of the form, or `null` while they load. */
  value: readonly RelationEntry[] | null;
  /** The item the links are of: the picker lists only items it may be linked with. A new item has none. */
  item?: string;
  /** A link to add: a pick, or the Undo of a removal. */
  onAdd: (id: string) => void;
  /** ✕ of an entry. */
  onRemove: (id: string) => void;
  /** The server's refusal of a link of this list. */
  error?: string;
  /** Why the stored links did not load. */
  loadError?: string;
  /** The links cannot change now: the buttons are off. */
  disabled?: boolean;
  /** Replaces the query of the picker (a story answers it). */
  fetchIds?: FetchIds;
};

/**
 * One link list of a form: the linked items, each with ✕ (and an Undo until Save for a link that Save removes), and "Add", which turns
 * into a search over the items. A pick, Cancel or Escape turn it back, and the focus returns to "Add". It holds no write and knows no draft.
 */
export function RelationField({ label, value, item, onAdd, onRemove, error, loadError, disabled = false, fetchIds }: RelationFieldProps) {
  const [picking, setPicking] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const errorId = useId();
  const box = useRef<HTMLDivElement>(null);
  // The row that takes the focus once it shows (`''`: "Add"), after the control that had it is gone.
  const wanted = useRef<string>(undefined);
  useEffect(() => {
    if (wanted.current === undefined || picking) return;
    const rows = [...(box.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    const row = rows.find((element) => element.dataset.row === wanted.current) ?? rows.at(-1);
    wanted.current = undefined;
    row?.querySelector('button')?.focus();
  });
  const close = () => {
    wanted.current = '';
    setPicking(false);
  };
  // Escape closes the open list first (the combobox), then the search; it never reaches the form or the drawer.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!listOpen) close();
  };

  return (
    <FormField label={label}>
      <div ref={box} className="grid w-full grid-cols-[minmax(0,1fr)] gap-2">
        {value === null && <Text variant="meta">{loadError ? `Could not load: ${loadError}` : 'Loading'}</Text>}
        {value && value.length > 0 && (
          <List label={label}>
            {value.map((entry) => (
              // As high as a list row, so that the hit areas of two ✕ do not overlap.
              <div key={entry.id} data-row={entry.id} data-testid="link-entry" className="grid min-h-(--row-height) grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  {entry.status && (
                    <span className="self-center">
                      <StatusLabel status={entry.status} dim={entry.removed} glyphOnly />
                    </span>
                  )}
                  <Text variant="body" tone={entry.removed ? 'dim' : undefined}>
                    {entry.title}
                  </Text>
                  <Text variant="id">{entry.id}</Text>
                </div>
                {entry.removed ? (
                  <Button
                    appearance="link"
                    label={`Keep link to ${entry.title}`}
                    disabled={disabled}
                    onClick={() => {
                      wanted.current = entry.id;
                      onAdd(entry.id);
                    }}
                  >
                    Undo
                  </Button>
                ) : (
                  <Button
                    icon={X}
                    size="small"
                    label={`Remove link to ${entry.title}`}
                    disabled={disabled}
                    onClick={() => {
                      wanted.current = entry.id;
                      onRemove(entry.id);
                    }}
                  />
                )}
                {entry.removed && <Text variant="meta">Removed when you save.</Text>}
              </div>
            ))}
          </List>
        )}
        {error && (
          <Text variant="meta" tone="danger" id={errorId}>
            {error}
          </Text>
        )}
        {picking && !disabled ? (
          <div className="grid gap-1" onKeyDown={onKeyDown}>
            <ItemPicker
              filter={item ? { eligibleLinkFor: item } : {}}
              label={`Add to ${label}`}
              exclude={value?.map((entry) => entry.id)}
              autoFocus
              fetchIds={fetchIds}
              onOpenChange={setListOpen}
              onPick={(id) => {
                close();
                onAdd(id);
              }}
            />
            <Button appearance="link" size="small" onClick={close} className="justify-self-start pointer-coarse:min-h-11">
              Cancel
            </Button>
          </div>
        ) : (
          // The row the focus returns to when the search closes or the last entry goes.
          <div data-row="" className="justify-self-start">
            <Button
              icon={Plus}
              size="small"
              appearance="outline"
              label={`Add to ${label}`}
              aria-describedby={error ? errorId : undefined}
              disabled={disabled || value === null}
              onClick={() => setPicking(true)}
            >
              Add
            </Button>
          </div>
        )}
      </div>
    </FormField>
  );
}
