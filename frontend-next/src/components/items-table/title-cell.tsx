import { useBlocked } from '@/lib/blocked';

/** The title, led by a mark while the server judges the item blocked. */
export function TitleCell({ id, title }: { id: string; title: string }) {
  const blocked = useBlocked(id);
  return (
    <span data-id={id} className="flex max-w-[60ch] items-center gap-2">
      {blocked && (
        <span data-testid="blocked" className="shrink-0 rounded-sm border border-border-strong px-1 text-xs text-text-muted">
          blocked
        </span>
      )}
      <span data-testid="title" className="truncate">{title}</span>
    </span>
  );
}
