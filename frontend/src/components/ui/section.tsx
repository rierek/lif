import { useId, type ReactNode } from 'react';

type SectionProps = {
  /** The name of the section: a small uppercase heading. */
  title: string;
  /** A count after the title, in brackets. */
  count?: number;
  /** `view`: a section directly under the page title (a wave of the board's list), headed by an `h2`. `group`: a group inside a section (Blocked by in Dependencies), headed by an `h4` in the meta role, not uppercase. `part`: a part of a page that holds several titled sections (Errors on Problems): an `h2` in the title role, a step above them. */
  level?: 'part' | 'view' | 'section' | 'group';
  /** The content. */
  children: ReactNode;
};

/** A titled section of a detail view, its content one below the other. */
export function Section({ title, count, level = 'section', children }: SectionProps) {
  const id = useId();
  const Heading = level === 'group' ? 'h4' : level === 'view' || level === 'part' ? 'h2' : 'h3';
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-1">
      <Heading
        id={id}
        className={level === 'group' ? 'text-meta font-medium text-text-muted' : level === 'part' ? 'text-title font-semibold text-text' : 'text-xs font-semibold tracking-wide text-text-muted uppercase'}
      >
        {title}
        {count !== undefined && <span className="ml-1 font-normal">({count})</span>}
      </Heading>
      {children}
    </section>
  );
}
