import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type IconButtonProps = {
  /** The accessible name; an icon has no text of its own. */
  label: string;
  /** Toggle state: sets `aria-pressed`. Leave it out for a plain button. */
  pressed?: boolean;
  /** The icon. */
  children: ReactNode;
} & Omit<ComponentProps<'button'>, 'children' | 'aria-label'>;

/** A square button for one icon. Its side is `--control-height`, 44 px under a coarse pointer. */
export function IconButton({ label, pressed, children, className, type = 'button', ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        'inline-flex size-(--control-height) shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-inset hover:text-text',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50',
        pressed && 'bg-inset text-text',
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
