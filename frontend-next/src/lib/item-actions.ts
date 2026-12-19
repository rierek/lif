import { Focus } from 'lucide-react';
import type { Glyph } from './glyphs';

/** One action on an item: what the item menu and the row actions of the table offer. */
export interface ItemAction {
  id: string;
  label: string;
  glyph: Glyph;
  /** `danger` for a destructive action (later: Delete). */
  appearance?: 'danger';
  run: () => void;
}

/**
 * The actions of one item. Today only "Scope to this item" exists (owner, 2026-12-19); Settings, Edit, Duplicate and
 * Delete come with their features. Pass `scope` only when the item can scope the list (it has children).
 */
export function itemActions(id: string, { scope }: { scope?: (id: string) => void }): ItemAction[] {
  return scope ? [{ id: 'scope', label: 'Scope to this item', glyph: Focus, run: () => scope(id) }] : [];
}
