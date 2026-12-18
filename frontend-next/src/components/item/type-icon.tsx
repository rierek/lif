import { Bug, Box, ClipboardList, Flag, Layers, Shapes, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { toneProps } from './tone';

// Default icon per built-in type; a type the configuration adds, or a name this table lacks, gets the fallback.
const ICONS: Record<string, LucideIcon> = { milestone: Flag, epic: Layers, feature: Box, task: ClipboardList, bug: Bug };

interface TypeIconProps {
  /** The item type name. Its colour comes from the workflow configuration; an unknown type is neutral. */
  type: string;
  /** Recede by colour (`text-text-dim`), for done or context rows. */
  dim?: boolean;
  /** Hide the icon from assistive technology, when the type name is written next to it. */
  decorative?: boolean;
  className?: string;
}

/** The icon of an item type in the colour of the workflow configuration. */
export function TypeIcon({ type, dim, decorative, className }: TypeIconProps) {
  const entry = useWorkflow().type(type);
  const Icon = ICONS[type] ?? Shapes;
  const tone = toneProps(entry.color, dim);
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': type };
  return <Icon {...a11y} data-testid="type-icon" data-known={entry.known} style={tone.style} className={cn('size-4 shrink-0', tone.className, className)} />;
}
