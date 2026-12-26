import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ExtraKeysDocument, type ExtraKeysQuery } from '@/graphql/writes/generated';
import { client } from '@/lib/client';
import { EXTRA_HINTS, keyProblem, keysToOffer, type ExtraRow, type KeyOffer } from './extra-keys-model';

export type ExtraKeyUse = ExtraKeysQuery['extraKeys'][number];

/** Every extra key name in use, asked anew each time "Add key" opens. */
export async function fetchExtraKeys(): Promise<readonly ExtraKeyUse[]> {
  const { data, error } = await client.query(ExtraKeysDocument, {}, { requestPolicy: 'network-only' }).toPromise();
  if (error) throw new Error(error.graphQLErrors[0]?.message ?? error.message);
  return data?.extraKeys ?? [];
}

/** From this many lines a list or a map scrolls in its own box, so the form stays short. */
const LONG = 20;

function NestedValue({ name, lines }: { name: string; lines: string }) {
  const long = lines.split('\n').length > LONG;
  return (
    <div
      className={`whitespace-pre-wrap wrap-anywhere ${long ? 'max-h-[30rem] overflow-y-auto rounded-md border border-border p-2' : ''}`}
      {...(long && { tabIndex: 0, role: 'region', 'aria-label': `Value of ${name}` })}
    >
      <Text variant="body">{lines}</Text>
    </div>
  );
}

export type ExtraKeysFieldProps = {
  /** The rows (`extraRows`); `null` while the stored values load. */
  rows: readonly ExtraRow[] | null;
  /** Why the stored values did not load. */
  error?: string;
  /** The keys cannot change now: the boxes keep their text, the buttons are off. */
  disabled?: boolean;
  /** A save runs: the boxes take text, the keys cannot be removed, brought back or added until it is answered. */
  busy?: boolean;
  /** A value was typed. `stored` is the text on disk, `undefined` for a new key. */
  onChange: (key: string, value: string, stored: string | undefined) => void;
  /** ✕ of a row; `stored` says whether the item carries the key. */
  onRemove: (key: string, stored: boolean) => void;
  /** Undo of a removal. */
  onKeep: (key: string, stored: string | undefined) => void;
  /** A key was picked or created. */
  onAdd: (key: string) => void;
  /** Replaces the query of the key names (a story answers it). */
  loadKeys?: () => Promise<readonly ExtraKeyUse[]>;
};

/**
 * The extra keys of the edit form: one row per key with its value in a box that grows, a list or a map as read-only lines, ✕ with an Undo
 * until Save, and "Add key", which turns into a field over the key names in use. It holds no write and knows no draft.
 */
export function ExtraKeysField({ rows, error, disabled = false, busy = false, onChange, onRemove, onKeep, onAdd, loadKeys = fetchExtraKeys }: ExtraKeysFieldProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const uses = useRef<Promise<readonly ExtraKeyUse[]>>(undefined);
  // The row that takes the focus once it shows (`null`: "Add key"), after the control that had it is gone.
  const wanted = useRef<string | null>(undefined);
  useEffect(() => {
    if (wanted.current === undefined) return;
    const row = [...(box.current?.querySelectorAll('[data-row]') ?? [])].find((element) => element.getAttribute('data-row') === (wanted.current ?? ''));
    const target = row?.querySelector<HTMLElement>('textarea') ?? row?.querySelector<HTMLElement>('button');
    if (target) {
      wanted.current = undefined;
      target.focus();
    }
  });
  const carried = rows?.map((row) => row.key) ?? [];
  const add = (name: string) => {
    const key = name.trim();
    setAdding(false);
    wanted.current = key;
    onAdd(key);
  };
  const cancel = () => {
    setAdding(false);
    wanted.current = null;
  };
  // Escape closes the open list first (the combobox), then the field; it never reaches the form or the drawer.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!listOpen) cancel();
  };

  return (
    <FormField label="Extra keys">
      {/* One column that never grows past the field: a wide child would push every ✕ out of the side column. */}
      <div ref={box} className="grid w-full grid-cols-[minmax(0,1fr)] gap-3">
        {rows === null && <Text variant="meta">{error ? `Could not load: ${error}` : 'Loading'}</Text>}
        {rows?.map((row, at) => {
          const boxId = `${id}-${at}`;
          const hint = row.kind === 'value' ? row.hint : row.kind === 'nested' ? EXTRA_HINTS.nested : null;
          const stored = row.kind === 'nested' || row.stored !== undefined;
          return (
            <div key={row.key} data-row={row.key} data-testid="extra-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
              <div className="col-start-1 row-start-1 min-w-0 wrap-anywhere">
                {row.kind === 'value' ? (
                  <label htmlFor={boxId}>
                    <Text variant="meta">{row.key}</Text>
                  </label>
                ) : (
                  <Text variant="meta">{row.key}</Text>
                )}
              </div>
              {row.kind === 'value' && (
                <div className="col-span-2 grid">
                  <TextField id={boxId} grow value={row.value} disabled={disabled} aria-describedby={hint ? `${boxId}-hint` : undefined} onValueChange={(value) => onChange(row.key, value, row.stored)} />
                </div>
              )}
              {row.kind === 'nested' && (
                <div className="col-span-2">
                  <NestedValue name={row.key} lines={row.lines} />
                </div>
              )}
              {/* After the value in the Tab order (design 4.1), placed at the end of the name's line. */}
              {row.kind !== 'removed' && (
                <div className="col-start-2 row-start-1">
                  <Button
                    icon={X}
                    size="small"
                    label={`Remove key ${row.key}`}
                    disabled={disabled || busy}
                    onClick={() => {
                      wanted.current = stored ? row.key : null;
                      onRemove(row.key, stored);
                    }}
                  />
                </div>
              )}
              {row.kind === 'removed' && (
                <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-2">
                  <Text variant="meta">{EXTRA_HINTS.removed}</Text>
                  <Button
                    appearance="link"
                    label={`Keep key ${row.key}`}
                    disabled={disabled || busy}
                    onClick={() => {
                      wanted.current = row.key;
                      onKeep(row.key, row.stored);
                    }}
                  >
                    Undo
                  </Button>
                </div>
              )}
              {hint && (
                <div className="col-span-2">
                  <Text variant="meta" id={`${boxId}-hint`}>
                    {hint}
                  </Text>
                </div>
              )}
            </div>
          );
        })}
        {rows !== null &&
          (adding && !disabled && !busy ? (
            <div className="flex items-center gap-1" onKeyDown={onKeyDown}>
              <div className="min-w-0 flex-1">
                <Combobox<KeyOffer<ExtraKeyUse>>
                  aria-label="Add a key"
                  autoFocus
                  defaultOpen
                  placeholder="Key name"
                  loadItems={(query) => uses.current!.then((all) => keysToOffer(all, carried, query))}
                  debounceMs={0}
                  value={null}
                  onValueChange={(use) => use && add(use.name)}
                  itemLabel={(use) => ('create' in use ? `Create key ${use.name}` : use.name)}
                  itemKey={(use) => ('create' in use ? `create:${use.name}` : use.name)}
                  itemDetail={(use) => ('create' in use ? undefined : `used on ${use.count} ${use.count === 1 ? 'item' : 'items'}`)}
                  onCreate={add}
                  validateCreate={(text) => keyProblem(text, carried)}
                  onOpenChange={setListOpen}
                  labels={{ create: (text) => `Create key ${text}` }}
                />
              </div>
              <Button icon={X} size="small" label="Cancel adding a key" onClick={cancel} />
            </div>
          ) : (
            // The row the focus returns to when a new key is dropped or the field is closed.
            <div data-row="" className="justify-self-start">
              <Button
                icon={Plus}
                size="small"
                appearance="outline"
                disabled={disabled || busy}
                onClick={() => {
                  uses.current = loadKeys();
                  uses.current.catch(() => {}); // the list says why it did not load
                  setListOpen(true);
                  setAdding(true);
                }}
              >
                Add key
              </Button>
            </div>
          ))}
      </div>
    </FormField>
  );
}
