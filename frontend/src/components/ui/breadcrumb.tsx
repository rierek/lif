import { plainClick } from '@/lib/plain-click';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** One step of the trail: its name and, when it can be chosen, what choosing it does. */
export interface Crumb {
  id: string;
  label: string;
  onSelect?: () => void;
  /** The address of the step: it is then a link, and `onSelect` answers a plain click only. */
  href?: string;
}

type BreadcrumbProps = {
  /** The steps, the outermost first. */
  items: readonly Crumb[];
  /** The accessible name of the trail. */
  label: string;
  /** One line: the steps share the room and end with an ellipsis; `title` holds the whole name. */
  nowrap?: boolean;
};

/** A trail of steps in small muted text, each followed by a slash; a step that can be chosen is a link (`href`) or a link-like button. */
export function Breadcrumb({ items, label, nowrap = false }: BreadcrumbProps) {
  return (
    // On touch a link is a control high with its text in the middle: the trail moves up, so the text starts where a term beside it does.
    <nav aria-label={label} className={cn('text-xs text-text-muted', nowrap && items.some((step) => step.href !== undefined) && 'pointer-coarse:-mt-3.5')}>
      {/* A link on one line has room beside its text for the focus ring; the row moves out by as much, so the text stays in line. */}
      <ol className={cn('flex gap-x-1', nowrap ? 'min-w-0 overflow-hidden' : 'flex-wrap', nowrap && items.some((step) => step.href !== undefined) && '-mx-1')}>
        {items.map((step) => (
          <li key={step.id} className={cn("after:ml-1 after:content-['/']", nowrap && 'flex min-w-0 items-center')}>
            {step.href !== undefined ? (
              <a
                href={step.href}
                onClick={step.onSelect && plainClick(step.onSelect)}
                title={step.label}
                className={cn('underline underline-offset-2 hover:decoration-2', nowrap && 'flex min-w-0 items-center px-1 py-1 focus-visible:-outline-offset-2 pointer-coarse:min-h-(--control-height)')}
              >
                <span className={nowrap ? 'truncate' : 'wrap-anywhere'}>{step.label}</span>
              </a>
            ) : step.onSelect ? (
              // On one line the button gives way, so its name ends in an ellipsis before the "/"; on touch it has the control height.
              <Button appearance="link" size="small" className={nowrap ? 'min-w-0 shrink focus-visible:-outline-offset-2 pointer-coarse:min-h-(--control-height)' : undefined} title={nowrap ? step.label : undefined} onClick={step.onSelect}>
                {nowrap ? <span className="truncate">{step.label}</span> : step.label}
              </Button>
            ) : (
              <span className={nowrap ? 'truncate' : undefined}>{step.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
