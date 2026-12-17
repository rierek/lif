import { useBlocked } from '@/lib/blocked';

/**
 * The title, led by a mark while the server judges the item blocked.
 * With `meta` (the phone list) the title wraps to two lines and a muted line of facts follows it.
 */
export function TitleCell({ id, title, meta }: { id: string; title: string; meta?: string }) {
  const blocked = useBlocked(id);
  const mark = blocked && (
    <span data-testid="blocked" className="shrink-0 rounded-sm border border-border-strong px-1 text-xs text-text-muted">
      blocked
    </span>
  );
  if (meta === undefined)
    return (
      <span data-id={id} className="flex max-w-[60ch] items-center gap-2">
        {mark}
        <span data-testid="title" className="truncate">{title}</span>
      </span>
    );
  return (
    <span data-id={id} className="block">
      <span className="flex items-start gap-2 leading-5">
        {mark}
        <span data-testid="title" className="line-clamp-2 whitespace-normal break-words">{title}</span>
      </span>
      <span data-testid="meta" className="mt-0.5 block truncate whitespace-nowrap text-xs leading-4 text-text-muted">{meta}</span>
    </span>
  );
}
