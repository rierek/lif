import { Button } from './button';

/** One step of the trail: its name and, when it can be chosen, what choosing it does. */
export interface Crumb {
  id: string;
  label: string;
  onSelect?: () => void;
}

type BreadcrumbProps = {
  /** The steps, the outermost first. */
  items: readonly Crumb[];
  /** The accessible name of the trail. */
  label: string;
};

/** A trail of steps in small muted text, each followed by a slash; a step that can be chosen is a link-like button. */
export function Breadcrumb({ items, label }: BreadcrumbProps) {
  return (
    <nav aria-label={label} className="text-xs text-text-muted">
      <ol className="flex flex-wrap gap-x-1">
        {items.map((step) => (
          <li key={step.id} className="after:ml-1 after:content-['/']">
            {step.onSelect ? (
              <Button appearance="link" size="small" onClick={step.onSelect}>
                {step.label}
              </Button>
            ) : (
              <span>{step.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
