import { cva } from 'class-variance-authority';
import { Children, type ComponentProps, type ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: { text: 'gap-1.5 px-3 text-sm', 'icon-text': 'gap-1.5 px-3 text-sm', icon: '' },
      appearance: {
        ghost: 'text-text-muted hover:bg-inset hover:text-text',
        outline: 'border border-border-strong py-1 text-text hover:bg-inset',
        link: 'text-text-muted underline-offset-2 hover:underline',
        danger: 'text-status-danger hover:bg-status-danger-soft'
      },
      // `small` is a 24 px box whose hit area grows to the row height (44 px under a coarse pointer), never past the row.
      size: { default: '', small: 'relative after:absolute after:-inset-y-[calc((var(--row-height)-1.5rem)/2)]' }
    },
    compoundVariants: [
      { variant: 'icon', size: 'default', class: 'size-(--control-height)' },
      { variant: 'icon', size: 'small', class: 'size-6 after:-inset-x-2.5' },
      { variant: ['text', 'icon-text'], size: 'default', class: 'min-h-(--control-height)' },
      { variant: ['text', 'icon-text'], size: 'small', class: 'h-6 px-2 text-xs after:inset-x-0' },
      { appearance: 'link', class: 'min-h-0 px-0' }
    ]
  }
);

type Content =
  /** An icon alone: `label` is required, it is the accessible name and the tooltip. */
  | { icon: Glyph; label: string; children?: ReactNode }
  /** Text, with an icon before it or not; `label` then overrides the accessible name. */
  | { icon?: Glyph; label?: string; children: ReactNode };

export type ButtonProps = Content & {
  /** The look: `ghost` (quiet, the default), `outline` (framed), `link` (text only), `danger` (destructive). */
  appearance?: 'ghost' | 'outline' | 'link' | 'danger';
  /** `default` is `--control-height`; `small` is a 24 px box for rows, with the hit area of the row. */
  size?: 'default' | 'small';
  className?: string;
} & Omit<ComponentProps<'button'>, 'children' | 'className'>;

/**
 * A native `<button type="button">`. The variant follows from the content, never set: `icon` without text is the icon variant
 * (square, `--control-height`), `icon` with text is icon-text, text alone is text; `data-variant` names it.
 * Selection belongs to ToggleGroup, so there is no pressed state. No Base UI Button: it adds about 2 KB gzip to the first load
 * and nothing a native button lacks here.
 */
export function Button({ icon, label, children, appearance = 'ghost', size = 'default', className, ...props }: ButtonProps) {
  const variant = icon ? (Children.toArray(children).length > 0 ? 'icon-text' : 'icon') : 'text';
  return (
    <button type="button" aria-label={label} title={label} data-variant={variant} className={cn(buttonVariants({ variant, appearance, size }), className)} {...props}>
      {icon && <Icon glyph={icon} />}
      {children}
    </button>
  );
}
