import { colorValue } from '@/lib/workflow';
import { cn } from '@/lib/utils';

const TONE = { success: 'bg-status-success', warning: 'bg-status-warning', info: 'bg-status-info', danger: 'bg-status-danger' } as const;

type StatusIndicatorProps =
  | {
      /** A state of the app (the live feed): a FEK status colour. */
      tone: keyof typeof TONE;
      /** Not with `tone`. */
      color?: never;
    }
  | {
      /** A workflow colour name (a Catppuccin tone, `#rrggbb` or empty). */
      color: string;
      /** Not with `color`. */
      tone?: never;
    };

/**
 * A colour dot beside a written name; it only supports the text, which carries the meaning. For an item status use
 * the Icon status glyph instead: shape and colour, not colour alone.
 */
export function StatusIndicator({ tone, color }: StatusIndicatorProps) {
  return <span aria-hidden className={cn('size-2 rounded-full', tone && TONE[tone])} style={tone ? undefined : { backgroundColor: colorValue(color) }} />;
}
