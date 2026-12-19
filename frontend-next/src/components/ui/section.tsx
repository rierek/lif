import { useId, type ReactNode } from 'react';

type SectionProps = {
  /** The name of the section: a small uppercase heading. */
  title: string;
  /** A count after the title, in brackets. */
  count?: number;
  /** The title names the section for assistive technology only; no heading shows. */
  labelOnly?: boolean;
  /** The content. */
  children: ReactNode;
};

/** A titled section of a detail view, its content one below the other. */
export function Section({ title, count, labelOnly = false, children }: SectionProps) {
  const id = useId();
  if (labelOnly) {
    return (
      <section aria-label={title} className="grid grid-cols-1 gap-1">
        {children}
      </section>
    );
  }
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-1">
      <h3 id={id} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
        {title}
        {count !== undefined && <span className="ml-1 font-normal">({count})</span>}
      </h3>
      {children}
    </section>
  );
}
