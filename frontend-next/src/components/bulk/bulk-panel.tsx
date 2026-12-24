import { Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { MENU_SURFACE } from '@/components/ui/menu-surface';
import { Popover } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { failureText, sharedFailure, type BulkOutcome, type Created } from './bulk-model';

type BulkPanelProps = {
  /** How many items are checked; with none the bar keeps only what the last change did, and Clear is "Close". */
  count: number;
  /** Why the changes are off (a stale or refused connection). The bar says it. */
  reason?: string | null;
  /** A write is running: Clear and Undo wait for its answer. */
  busy?: boolean;
  /** Uncheck every item and close the bar. */
  onClear: () => void;
  /** With this, the last change can be taken back. */
  onUndo?: () => void;
  /** What the last change did. */
  outcome: BulkOutcome | null;
  /** The title of an item by its ID, for the lines of a refusal. */
  titleOf: (id: string) => string;
  /** Repeats a change that the server refused for a conflict. */
  onAgain: () => void;
  /** Takes the message of a refusal or a stop away. */
  onDismiss: () => void;
  /** The menus of the fields, in their order; the last ones go into "More" when the row is too narrow for all. */
  menus?: readonly ReactNode[];
};

const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
const made = (created: Created) => `${created.id} “${created.title}”`;
const BUSY = 'A bulk change is being written.';

/** The one line of a change that was written, in the row of the bar; a change that failed reports over the list. */
function doneLine(outcome: BulkOutcome | null): string {
  if (outcome?.kind === 'done') return outcome.count === 0 ? 'Nothing to change' : `Changed ${items(outcome.count)}`;
  return outcome?.kind === 'undone' ? `Undone ${items(outcome.count)}` : '';
}

function headline(outcome: Exclude<BulkOutcome, { kind: 'done' | 'undone' }>): string {
  switch (outcome.kind) {
    case 'refused':
      return 'Nothing was changed.';
    case 'undo-refused':
      return 'Nothing was undone.';
    case 'partial': {
      const [did, not] = outcome.undo ? ['Undone', 'undone'] : ['Changed', 'changed'];
      return `${did} ${items(outcome.changed)}, then stopped. ${items(outcome.notChanged)} not ${not}.`;
    }
    case 'error':
      return outcome.message;
  }
}

/**
 * The bar that takes the place of the toolbar row while items are checked or a result is open, in the room of that row, so the list
 * never moves: the count, Clear, Undo, one line about the last change and the menus. A refusal or a stop is an alert over the list
 * that names what happened to each item. A control of the bar that goes away hands the focus to Undo, else to the count.
 */
export function BulkPanel({ count, reason = null, busy = false, onClear, onUndo, outcome, titleOf, onAgain, onDismiss, menus = [] }: BulkPanelProps) {
  const section = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const bar = section.current!;
    if (!focused.current || focused.current.isConnected || document.activeElement !== document.body) return;
    (bar.querySelector<HTMLElement>('[data-bar=undo]') ?? bar.querySelector<HTMLElement>('[data-bar=count]') ?? bar.querySelector<HTMLElement>('[data-bar=clear]'))?.focus();
  });

  const done = doneLine(outcome);
  const problem = outcome && outcome.kind !== 'done' && outcome.kind !== 'undone' ? outcome : null;
  const created =
    outcome?.created && !problem ? (outcome.kind === 'done' ? `Created ${made(outcome.created)}.` : `The new item ${made(outcome.created)} was kept.`) : null;

  // How many menus stand in the row. Every change of what else is in it starts with all of them; each pass that overflows folds one.
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = row.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const shown = count > 0 ? menus.length : 0;
  const key = [width, count, Boolean(onUndo), done, created, reason].join('|');
  const [fit, setFit] = useState({ key, inline: shown });
  if (fit.key !== key) setFit({ key, inline: shown });
  useLayoutEffect(() => {
    const el = row.current!;
    if (fit.inline > 0 && el.scrollWidth > el.clientWidth) setFit({ key: fit.key, inline: fit.inline - 1 });
  }, [fit]);

  const off = reason ?? (busy ? BUSY : null);
  const failures = !problem || problem.kind === 'error' ? [] : problem.kind === 'partial' ? [problem.stoppedAt] : problem.failures;
  const shared = sharedFailure(failures);

  return (
    <section
      ref={section}
      aria-label="Bulk changes"
      data-testid="bulk-bar"
      data-slot="row-cover"
      onFocus={(event) => {
        // A menu renders in a portal: its items are no part of the bar, the button that opened it stays the element to come back from.
        if (event.currentTarget.contains(event.target)) focused.current = event.target;
      }}
      className="absolute inset-0 rounded-md bg-inset text-sm text-text outline-1 -outline-offset-1 outline-border outline-solid"
    >
      <div ref={row} className="flex h-full items-center gap-2 px-2">
        {count > 0 && (
          <span data-bar="count" data-testid="bulk-count" tabIndex={-1} className="shrink-0 rounded-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-focus-ring">
            {count} selected
          </span>
        )}
        <Button size="small" data-bar="clear" title={busy ? BUSY : undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClear}>
          {count > 0 ? 'Clear' : 'Close'}
        </Button>
        {onUndo && (
          <Button size="small" icon={Undo2} data-bar="undo" data-testid="bulk-undo" title={off ?? undefined} aria-disabled={off !== null || undefined} onClick={off === null ? onUndo : undefined}>
            Undo
          </Button>
        )}
        <div className={cn('flex min-w-0 flex-1 items-baseline gap-2', fit.inline > 0 && (done || reason) && 'min-w-40')}>
          {/* Always there, so its text is announced when it arrives. */}
          <div className="min-w-0">
            <Text variant="body" role="status" truncate data-testid="bulk-done" title={done || undefined}>
              {done}
            </Text>
          </div>
          {created && (
            <div className="min-w-0">
              <Text variant="description" truncate data-testid="bulk-created" title={created}>
                {created}
              </Text>
            </div>
          )}
          {reason !== null && (
            <div className="min-w-0">
              <Text variant="meta" truncate data-testid="bulk-blocked" title={reason}>
                {reason}
              </Text>
            </div>
          )}
        </div>
        {menus.slice(0, fit.inline)}
        {fit.inline < shown && (
          <Popover label="More" disabled={off}>
            {/* One row height from button to button, so their hit areas do not cover each other. */}
            {() => <div className="grid justify-items-start gap-[calc(var(--row-height)-1.5rem)] py-[calc((var(--row-height)-1.5rem)/2)] px-1">{menus.slice(fit.inline)}</div>}
          </Popover>
        )}
      </div>
      {problem && (
        <div data-testid="bulk-problem" className={cn('absolute inset-x-0 top-full z-20 mt-1 grid gap-2 wrap-anywhere', MENU_SURFACE, 'p-3')}>
          <div className="flex items-start justify-between gap-3">
            <Alert>{headline(problem)}</Alert>
            <span className="flex shrink-0 gap-2">
              {problem.kind === 'refused' && problem.again && (
                <Button appearance="outline" size="small" onClick={onAgain}>
                  Apply again
                </Button>
              )}
              <Button appearance="outline" size="small" onClick={onDismiss}>
                Dismiss
              </Button>
            </span>
          </div>
          {shared !== null && (
            <Text variant="body" data-testid="bulk-shared">
              Refused for these {failures.length} items: {shared}
            </Text>
          )}
          {failures.length > 0 && (
            <ul aria-label="Refused items" tabIndex={0} className="grid max-h-[calc(8*var(--control-height))] gap-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-focus-ring">
              {failures.map((failure) => (
                <li key={failure.id} data-testid="bulk-failure">
                  <Text variant="id" tone="dim">
                    {failure.id}
                  </Text>{' '}
                  {titleOf(failure.id)}
                  {shared === null && `: ${failureText(failure)}`}
                </li>
              ))}
            </ul>
          )}
          {problem.created && (
            <Text variant="description" data-testid="bulk-created">
              The new item {made(problem.created)} exists.
            </Text>
          )}
        </div>
      )}
    </section>
  );
}
