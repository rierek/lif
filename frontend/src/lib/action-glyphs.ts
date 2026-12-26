// The glyph of an entry of an item menu that brings none of its own, by the ID of the action: one map for the menu of `ItemMenu` and
// the row menus of the table, so that one entry looks the same in both. Only lazy code imports it: the first load carries no menu glyphs.
import { Archive, ArchiveRestore, ArrowRightLeft, CircleCheckBig, CircleX, Copy, Flag, Focus, PanelRightOpen, Pencil, Plus, Shapes, SignalHigh, Tags, Trash2, Waves, Workflow } from 'lucide-react';
import type { Glyph } from '@/lib/glyphs';
import type { ItemActionId } from '@/lib/interaction-core';

const BY_ACTION = {
  'item.open': PanelRightOpen,
  'item.edit': Pencil,
  'item.scope': Focus,
  'item.show-in': Focus,
  'item.in-roadmap': Flag,
  'go.waves': Waves,
  'item.status': ArrowRightLeft,
  'item.type': Shapes,
  'item.priority': SignalHigh,
  'item.parent': Workflow,
  'item.tags': Tags,
  'item.complete': CircleCheckBig,
  'item.scrap': CircleX,
  'item.copy': Copy,
  'item.create': Plus,
  'item.archive': Archive,
  'item.unarchive': ArchiveRestore,
  'item.delete': Trash2
} satisfies Record<ItemActionId | 'item.show-in' | 'item.type' | 'item.priority' | 'item.parent' | 'item.tags', Glyph>;

export const actionGlyph = (id: string): Glyph | undefined => (BY_ACTION as Record<string, Glyph>)[id];
