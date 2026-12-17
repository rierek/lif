import { createContext, useContext, type ReactNode } from 'react';

/** Why the field actions of the bar are off (stale connection, read-only server), or `undefined` when they are on. */
const BlockedContext = createContext<string | undefined>(undefined);
export const useBulkBlocked = () => useContext(BlockedContext);

/**
 * The bar above the list while rows are checked: the count, Clear, and the field actions (`children`, each reads `useBulkBlocked`).
 * Clear stays on when the writes are off; the reason shows next to the actions.
 */
export function BulkBar({ count, onClear, blocked, children }: { count: number; onClear: () => void; blocked?: string; children?: ReactNode }) {
  return (
    <section
      aria-label="Bulk changes"
      data-testid="bulk-bar"
      className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-inset px-3 py-2 text-sm text-text"
    >
      <span data-testid="bulk-count" className="font-medium">
        {count} selected
      </span>
      <button
        type="button"
        onClick={onClear}
        className="min-h-8 rounded-sm px-2 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring"
      >
        Clear
      </button>
      <BlockedContext.Provider value={blocked}>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </BlockedContext.Provider>
      {blocked && (
        <span data-testid="bulk-blocked" className="text-xs text-text-muted">
          {blocked}
        </span>
      )}
    </section>
  );
}
