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
    <nav aria-label={label} className="text-xs text-text-muted">
      <ol className={cn('flex gap-x-1', nowrap ? 'min-w-0 overflow-hidden' : 'flex-wrap')}>
        {items.map((step) => (
          <li key={step.id} className={cn("after:ml-1 after:content-['/']", nowrap && 'flex min-w-0 items-center')}>
            {step.href !== undefined ? (
              <a
                href={step.href}
                onClick={step.onSelect && plainClick(step.onSelect)}
                title={step.label}
                className={cn('underline underline-offset-2 hover:decoration-2', nowrap && 'flex min-w-0 items-center pointer-coarse:min-h-(--control-height)')}
              >
                <span className={nowrap ? 'truncate' : 'wrap-anywhere'}>{step.label}</span>
              </a>
            ) : step.onSelect ? (
              // On one line the button gives way, so its name ends in an ellipsis before the "/"; on touch it has the control height.
              <Button appearance="link" size="small" className={nowrap ? 'min-w-0 shrink pointer-coarse:min-h-(--control-height)' : undefined} title={nowrap ? step.label : undefined} onClick={step.onSelect}>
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
