import type { LinkProps } from '@tanstack/react-router';
import { Archive, Compass, ListTodo, Trash2, type LucideIcon } from 'lucide-react';

/** One place of the navigation: its route, its name and the glyph the Sidebar and the tabs show beside the name. */
export interface Destination {
  to: NonNullable<LinkProps['to']>;
  label: string;
  glyph: LucideIcon;
}

/** The places the navigation lists. Only what exists in the build; add a line when a route lands. */
export const DESTINATIONS: readonly Destination[] = [
  { to: '/start', label: 'Start', glyph: Compass },
  { to: '/items', label: 'Items', glyph: ListTodo },
  { to: '/archive', label: 'Archive', glyph: Archive },
  { to: '/trash', label: 'Trash', glyph: Trash2 }
];
