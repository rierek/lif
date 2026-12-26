import type { Glyph } from '@/lib/glyphs';
import { toneProps } from '@/lib/tone';
import { cn } from '@/lib/utils';

type IconProps = {
  /** The glyph: a lucide icon or a lif glyph (`src/lib/glyphs.ts`, `workflow.status(name).glyph`). */
  glyph: Glyph;
  /** The accessible name and tooltip. Leave it out when text beside the icon names the same thing: the icon is then hidden from assistive technology. */
  label?: string;
  /** A workflow colour name (a Catppuccin tone, `#rrggbb` or empty). Unset, the icon takes the text colour around it. */
  tone?: string;
  /** Recede by colour (`text-text-dim`), for done or context rows. Wins over `tone`. */
  dim?: boolean;
  /** `default` is 1 rem, `small` 0.875 rem, `large` 1.25 rem (a glyph that leads a property, the status in the item drawer). */
  size?: 'default' | 'small' | 'large';
} & { [data: `data-${string}`]: string | number | boolean | undefined };

const SIZE = { default: 'size-4', small: 'size-3.5', large: 'size-5' } as const;

/** One glyph. A tone is darkened on a light surface to keep 3:1 (`src/lib/tone.ts`); a grey or empty tone reads as neutral text. */
export function Icon({ glyph: Glyph, label, tone, dim = false, size = 'default', ...data }: IconProps) {
  const colour = tone === undefined ? { className: dim ? 'text-text-dim' : '' } : toneProps(tone, dim);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <Glyph {...data} {...a11y} data-glyph={Glyph.displayName} style={colour.style} className={cn(SIZE[size], 'shrink-0', colour.className)}>
      {label && <title>{label}</title>}
    </Glyph>
  );
}
