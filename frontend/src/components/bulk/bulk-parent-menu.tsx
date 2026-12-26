import { useMemo, useRef } from 'react';
import { ParentPicker } from '@/components/item-picker/parent-picker';
import { MENU_FOOTER } from '@/components/ui/menu-surface';
import { Popover, PopoverRow } from '@/components/ui/popover';
import type { FetchIds } from '@/lib/item-ids';
import type { Row } from '@/lib/live-store';

type BulkParentMenuProps = {
  /** The checked items: the list offers only items that may hold every one of them. */
  rows: readonly Row[];
  /** Why the parent cannot change now. */
  disabled?: string | null;
  /** A pick of an existing item. */
  onPick: (id: string) => void;
  /** No parent. */
  onClear: () => void;
  /** A typed title that names no item: a new parent of the first eligible type. */
  onCreate: (title: string, type: string) => void;
  /** Replaces the query of the picker (a story answers it). */
  fetchIds?: FetchIds;
};

/** The parent of the checked items: a search over the eligible parents, "Create ... as <type>" for a new one, and "No parent". */
export function BulkParentMenu({ rows, disabled = null, onPick, onClear, onCreate, fetchIds }: BulkParentMenuProps) {
  return (
    <Popover label="Parent" disabled={disabled}>
      {(close) => (
        <ParentPanel
          rows={rows}
          fetchIds={fetchIds}
          onPick={(id) => {
            close();
            onPick(id);
          }}
          onClear={() => {
            close();
            onClear();
          }}
          onCreate={(title, type) => {
            close();
            onCreate(title, type);
          }}
        />
      )}
    </Popover>
  );
}

// Its own component, so the set of checked IDs is stable while the panel is open (the picker asks the server for it).
function ParentPanel({ rows, onPick, onClear, onCreate, fetchIds }: Omit<BulkParentMenuProps, 'disabled'>) {
  const parentFor = useMemo(() => ({ items: rows.map((row) => row.id) }), [rows]);
  // The list opens below the whole panel: "No parent" at its foot stays in reach.
  const panel = useRef<HTMLDivElement>(null);
  return (
    <div ref={panel} className="grid gap-1">
      <div className="p-1">
        <ParentPicker parentFor={parentFor} label="Parent of the checked items" autoFocus noteAtOnce popupAnchor={panel} fetchIds={fetchIds} onPick={onPick} onCreate={onCreate} />
      </div>
      <span className={MENU_FOOTER}>
        <PopoverRow onClick={onClear}>No parent</PopoverRow>
      </span>
    </div>
  );
}
