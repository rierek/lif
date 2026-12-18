import { cn } from '@/lib/utils';
import { useWorkflow, type Entry } from '@/lib/workflow';
import { toneProps } from './tone';

// The shape ladder of the statuses that are not archived, in config order. The last shape repeats for more statuses.
const LADDER = ['half', 'empty', 'dashed', 'dot', 'ring'] as const;

type Shape = (typeof LADDER)[number] | 'check' | 'cross';

interface StatusGlyphProps {
  /** The status name. Shape and colour come from the workflow configuration; an unknown status is an empty neutral ring. */
  status: string;
  /** Recede by colour (`text-text-dim`), for done or context rows. */
  dim?: boolean;
}

function SvgShape({ shape }: { shape: Shape }) {
  switch (shape) {
    case 'half':
      return (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4a4 4 0 0 1 0 8z" fill="currentColor" stroke="none" />
        </>
      );
    case 'empty':
      return <circle cx="8" cy="8" r="6" />;
    case 'dashed':
      return <circle cx="8" cy="8" r="6" strokeDasharray="2.4 2.4" />;
    case 'dot':
      return <circle cx="8" cy="8" r="3" fill="currentColor" stroke="none" />;
    case 'ring':
      return <circle cx="8" cy="8" r="5.25" strokeWidth="3" />;
    case 'check':
      return (
        <>
          <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
          <path d="M5.25 8.25 7.25 10.25 10.75 6" stroke="var(--canvas)" />
        </>
      );
    case 'cross':
      return (
        <>
          <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
          <path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" stroke="var(--canvas)" />
        </>
      );
  }
}

function shapeOf(entry: Entry, statuses: readonly Entry[]): Shape {
  if (entry.archive) return entry.name === statuses.find((s) => s.archive)?.name ? 'check' : 'cross';
  const rung = statuses.filter((s) => !s.archive).findIndex((s) => s.name === entry.name);
  return rung < 0 ? 'empty' : LADDER[Math.min(rung, LADDER.length - 1)];
}

/**
 * The status as a shape in its configured colour. The shape comes from traits, never from names: the first archive
 * status is a check, further archive statuses a cross, the others follow the config order along the ladder
 * half, empty, dashed, dot, ring. The name is the accessible name and the tooltip.
 */
// ponytail: custom workflows get unambiguous but arbitrary shapes, and the fifth status on repeats the ring.
// Upgrade path: a `glyph` config field per status (sibling of beans-q9j0).
export function StatusGlyph({ status, dim }: StatusGlyphProps) {
  const workflow = useWorkflow();
  const entry = workflow.status(status);
  const shape = shapeOf(entry, workflow.statuses);
  const tone = toneProps(entry.color, dim);
  return (
    <svg
      role="img"
      aria-label={entry.name}
      data-testid="status"
      data-known={entry.known}
      data-color={entry.color}
      data-shape={shape}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      style={tone.style}
      className={cn('size-4 shrink-0', tone.className)}
    >
      <title>{entry.name}</title>
      <SvgShape shape={shape} />
    </svg>
  );
}
