import { cn } from '@/lib/utils';

interface IdTextProps {
  /** The item ID, written as it is. */
  id: string;
  /** Recede by colour (`text-text-dim`), for done or context rows. */
  dim?: boolean;
}

/** An item ID in the code font, quiet by default (`text-text-faint`). */
export function IdText({ id, dim }: IdTextProps) {
  return <span className={cn('font-(family-name:--font-code) text-xs whitespace-nowrap', dim ? 'text-text-dim' : 'text-text-faint')}>{id}</span>;
}
