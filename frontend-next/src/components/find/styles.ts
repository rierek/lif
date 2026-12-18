import { cn } from '@/lib/utils';

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
export const BUTTON = cn('inline-flex min-h-(--control-height) items-center gap-1.5 rounded-md border border-border-strong px-3 py-1 text-sm text-text hover:bg-inset', FOCUS);
