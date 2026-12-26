import { cva } from 'class-variance-authority';
import { Children, type ComponentProps, type ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
  {
    variants: {
      variant: { text: 'gap-1.5 px-3 text-sm', 'icon-text': 'gap-1.5 px-3 text-sm', icon: '' },
      appearance: {
        ghost: 'text-text-muted hover:bg-inset hover:text-text',
        outline: 'border border-border-strong py-1 text-text hover:bg-inset',
        // The one filled button: the main action of a dialog (owner pick, beans-o0w9).
        primary: 'border border-primary bg-primary py-1 text-primary-foreground hover:opacity-90',
        link: 'text-text-muted underline-offset-2 hover:underline',
        danger: 'border border-status-danger py-1 text-status-danger hover:bg-status-danger-soft',
        // A heading that is a button (the title of a view): the type of its heading, the text starting where a plain title starts.
        title: 'text-text hover:bg-inset'
      },
      // `small` is a 24 px box whose hit area grows to the row height (44 px under a coarse pointer), never past the row.
      size: { default: '', small: 'relative after:absolute after:-inset-y-[calc((var(--row-height)-1.5rem)/2)]' }
    },
    compoundVariants: [
      { variant: 'icon', size: 'default', class: 'size-(--control-height)' },
      { variant: 'icon', size: 'small', class: 'size-6 after:-inset-x-2.5' },
      { variant: ['text', 'icon-text'], size: 'default', class: 'min-h-(--control-height)' },
      { variant: ['text', 'icon-text'], size: 'small', class: 'h-6 px-2 text-xs after:inset-x-0' },
      // The hit area is counted from inside the frame: a framed small button adds its border.
      { appearance: ['outline', 'primary', 'danger'], size: 'small', class: 'after:-inset-y-[calc((var(--row-height)-1.5rem)/2+1px)]' },
      { appearance: ['outline', 'primary', 'danger'], variant: 'icon', size: 'small', class: 'after:-inset-x-[calc(0.625rem+1px)]' },
      { appearance: 'title', class: '-mx-1.5 max-w-[calc(100%+0.75rem)] flex-wrap justify-start gap-x-2 gap-y-1 px-1.5 align-top text-left text-[length:inherit] leading-[inherit]' },
      // A link is text: no box of its own, the height of its line, wrapped lines flush left.
      { appearance: 'link', class: 'h-auto min-h-0 justify-start px-0 text-left' },
      // A link action on its own: underlined, so it reads as one, with a hit area of the control height (44 px under a coarse pointer).
      { appearance: 'link', size: 'default', class: 'relative text-xs text-text underline after:absolute after:inset-x-0 after:-inset-y-[calc((var(--control-height)-1rem)/2)]' },
      // A small link sits between lines of text: a hit area beyond its line would cover the neighbouring rows.
      { appearance: 'link', size: 'small', class: 'after:hidden' }
    ]
  }
);

type Content =
  // An icon alone: `label` is required.
  | {
      /** The glyph (`ChevronRight`, a lif glyph); without text the Button is the icon variant. */
      icon: Glyph;
      /** The accessible name and the tooltip; required for an icon alone. */
      label: string;
      /** The text after the icon; leave it out for the icon variant. */
      children?: ReactNode;
    }
  // Text, with an icon before it or not.
  | {
      /** A glyph before the text: the icon-text variant. */
      icon?: Glyph;
      /** Overrides the accessible name the text gives; it is also the tooltip. */
      label?: string;
      /** The text: the text or icon-text variant. */
      children: ReactNode;
    };

export type ButtonProps = Content & {
  /** The look: `ghost` (quiet, the default), `outline` (framed), `primary` (filled in the brand colour: the main action of a dialog), `link` (text only), `danger` (destructive, framed in the danger colour), `title` (inside a heading, in its type). */
  appearance?: 'ghost' | 'outline' | 'primary' | 'link' | 'danger' | 'title';
  /** `default` is `--control-height`; `small` is a 24 px box for rows, with the hit area of the row. */
  size?: 'default' | 'small';
  /** Classes of a composer that owns the look around it (ReadyToggle); not for one-off styling. */
  className?: string;
} & Omit<ComponentProps<'button'>, 'children' | 'className'>;

/**
 * A native `<button type="button">`. The variant follows from the content, never set: `icon` without text is the icon variant
 * (square, `--control-height`), `icon` with text is icon-text, text alone is text; `data-variant` names it.
 * It has no pressed state of its own; a composer sets `aria-pressed` and the look (ReadyToggle). No Base UI Button: it adds about 2 KB gzip to the first load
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
