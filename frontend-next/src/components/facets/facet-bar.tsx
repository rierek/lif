import { Menu } from '@base-ui/react/menu';
import { useMemo, type ReactNode } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { cn } from '@/lib/utils';
import { clearFilters, countValues, isFiltered, toggleFacet, type Countable, type FacetKind } from './facet-state';
import { BUTTON, FOCUS } from './styles';

/** One filter field: the data-view column id and the values to pick from (the project's, in its order). */
export interface FacetField {
  id: string;
  title: string;
  options: readonly string[];
  /** What a row without a value of this field counts as, in the menu counts (the default priority). */
  none?: string;
}

export interface FacetBarProps {
  state: DataViewState;
  onChange: (state: DataViewState) => void;
  fields: readonly FacetField[];
  /** The rows the view shows: each value of a menu says how many of them have it. */
  rows: readonly Countable[];
  total: number;
  shown: number;
  /** What the scope chip names (the title of the scope item); the ID until the row is known. */
  scopeLabel?: string;
}

const POPUP = 'max-h-[min(28rem,70vh)] min-w-52 overflow-auto rounded-md border border-border bg-popover p-1 text-sm text-text shadow-md outline-none';
const ITEM = 'flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 outline-none data-highlighted:bg-inset';
const GROUP_LABEL = 'px-2 pt-2 pb-1 text-xs font-semibold text-text-muted';

const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 fill-none stroke-current stroke-2">
    <path d="M3 8.5l3.5 3.5L13 4.5" />
  </svg>
);

const GROUPS: readonly { kind: FacetKind; label: string }[] = [
  { kind: 'include', label: 'Only' },
  { kind: 'exclude', label: 'Not' }
];

function FacetMenu({ field, state, rows, onChange }: { field: FacetField; state: DataViewState; rows: readonly Countable[]; onChange: (s: DataViewState) => void }) {
  const choice = state.facets[field.id] ?? { include: [], exclude: [] };
  const chosen = choice.include.length + choice.exclude.length;
  // Display only: the count of the rows the view shows, not a filter of its own.
  const counts = useMemo(() => countValues(rows, field.id, field.none), [rows, field.id, field.none]);
  // A value the menu does not list (from a URL, say) stays visible, so it can be taken off again.
  const options = [...field.options, ...[...choice.include, ...choice.exclude].filter((v) => !field.options.includes(v))];
  return (
    <Menu.Root>
      <Menu.Trigger className={BUTTON} data-testid={`facet-${field.id}`} data-chosen={chosen || undefined}>
        {field.title}
        {chosen > 0 && <span className="rounded-full bg-inset px-1.5 text-xs tabular-nums">{chosen}</span>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={4} className="z-50">
          <Menu.Popup className={POPUP}>
            {GROUPS.map(({ kind, label }, i) => (
              <Menu.Group key={kind}>
                {i > 0 && <Menu.Separator className="my-1 h-px bg-border" />}
                <Menu.GroupLabel className={GROUP_LABEL}>{label}</Menu.GroupLabel>
                {options.map((value) => (
                  <Menu.CheckboxItem
                    key={value}
                    closeOnClick={false}
                    checked={choice[kind].includes(value)}
                    onCheckedChange={() => onChange(toggleFacet(state, field.id, kind, value))}
                    className={ITEM}
                    aria-label={`${label} ${value}`}
                    data-testid={`facet-${field.id}-${kind}-${value}`}
                  >
                    <span className="grid size-4 place-items-center">
                      <Menu.CheckboxItemIndicator>
                        <Check />
                      </Menu.CheckboxItemIndicator>
                    </span>
                    <span className="min-w-0 flex-1 truncate">{value}</span>
                    <span data-testid={`facet-${field.id}-count-${value}`} className="text-xs tabular-nums text-text-muted">
                      {counts.get(value) ?? 0}
                    </span>
                  </Menu.CheckboxItem>
                ))}
              </Menu.Group>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Toggle({ pressed, onClick, children, testId }: { pressed: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} data-testid={testId} className={cn(BUTTON, pressed && 'bg-inset font-semibold')}>
      {children}
    </button>
  );
}

/**
 * The filters of the items view: a menu per field (values to keep, values to hide), the blocked and blocking switches, the scope
 * chip, and "N of M" with a clear button while anything narrows the view. It only edits the data-view state; the server filter
 * follows from it (`toItemFilter`).
 */
export function FacetBar({ state, onChange, fields, rows, total, shown, scopeLabel }: FacetBarProps) {
  const filtered = isFiltered(state);
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      {fields.map((field) => (
        <FacetMenu key={field.id} field={field} state={state} rows={rows} onChange={onChange} />
      ))}
      <Toggle pressed={state.blocked} onClick={() => onChange({ ...state, blocked: !state.blocked })} testId="filter-blocked">
        Blocked
      </Toggle>
      <Toggle pressed={state.blocking} onClick={() => onChange({ ...state, blocking: !state.blocking })} testId="filter-blocking">
        Blocking
      </Toggle>
      {state.scope !== null && (
        <span data-testid="scope" className="inline-flex min-h-8 items-center gap-1 rounded-md border border-border-strong bg-inset pl-3 text-sm">
          <span>
            In <span className="font-semibold">{scopeLabel ?? state.scope}</span>
          </span>
          <button
            type="button"
            aria-label="Clear scope"
            onClick={() => onChange({ ...state, scope: null })}
            className={cn('grid size-8 place-items-center rounded-md hover:bg-canvas', FOCUS)}
          >
            ×
          </button>
        </span>
      )}
      <output role="status" data-testid="count" data-shown={shown} data-total={total} className="ml-auto text-sm text-text-muted tabular-nums">
        {filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? 'item' : 'items'}`}
      </output>
      {filtered && (
        <button type="button" data-testid="clear-filters" onClick={() => onChange(clearFilters(state))} className={BUTTON}>
          Clear filters
        </button>
      )}
    </div>
  );
}
