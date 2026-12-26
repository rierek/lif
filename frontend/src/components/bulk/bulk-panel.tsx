import { Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { MENU_SURFACE } from '@/components/ui/menu-surface';
import { Popover } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { useSingleKeys } from '@/lib/single-keys';
import { cn } from '@/lib/utils';
import { failureText, sharedFailure, undoFailureText, type BulkOutcome, type Created } from './bulk-model';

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
  /** With this, a change that archived items offers "Open archive" beside its line, at the row of `id`. */
  onOpenArchive?: (id: string) => void;
  /** Why the changes are off stands in the line of the bar, which has the room, in place of a note over the list and its head. */
  reasonInLine?: boolean;
};

const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
const made = (created: Created) => `${created.id} “${created.title}”`;
const BUSY = 'A bulk change is being written.';

/** The one line of a change that was written, in the row of the bar; a change that failed reports over the list. */
function doneLine(outcome: BulkOutcome | null): string {
  if (outcome?.kind === 'done') return outcome.count === 0 ? 'Nothing to change' : (outcome.said ?? `Changed ${items(outcome.count)}`);
  return outcome?.kind === 'undone' ? `Undone ${items(outcome.count)}` : '';
}

function headline(outcome: Exclude<BulkOutcome, { kind: 'done' | 'undone' }>): string {
  switch (outcome.kind) {
    case 'refused':
      return 'Nothing was changed.';
    case 'undo-refused':
      return outcome.still ? `Nothing was undone. ${outcome.still}` : 'Nothing was undone.';
    case 'partial': {
      const [did, not] = outcome.undo ? ['Undone', 'undone'] : ['Changed', 'changed'];
      return `${did} ${items(outcome.changed)}, then stopped. ${items(outcome.notChanged)} not ${not}.`;
    }
    case 'error':
      return outcome.message;
  }
}

/** Something of the bar stands outside it. `scrollHeight` cannot tell: it counts the buttons' hit areas. */
const overflows = (el: HTMLElement) =>
  el.scrollWidth > el.clientWidth || [...el.children].some((child) => (child as HTMLElement).offsetTop + (child as HTMLElement).offsetHeight > el.clientHeight + 1);

/** A row of the list that lies whole under `over`: the report gives way to it. */
function coveredRow(over: HTMLElement): boolean {
  const row = document.activeElement?.closest('[role="grid"] tbody tr');
  return !!row && row.getBoundingClientRect().bottom <= over.getBoundingClientRect().bottom;
}

/**
 * The bar that takes the place of the toolbar row while items are checked or a result is open, in the room of that row, so the list
 * never moves: the count, Clear, Undo, one line about the last change and the menus. Count and line are never cut: the menus that do
 * not fit go into "More", and Undo and the line keep their room before there is a result, so no menu moves when one appears. What
 * needs more than that line lies over the list: a refusal or a stop, the parent a change created, and why changes are off. Escape
 * closes the report or the note before anything else. A pick hands the focus to Undo, and so does a control of the bar that goes away.
 */
export function BulkPanel({ count, reason = null, busy = false, onClear, onUndo, outcome, titleOf, onAgain, onDismiss, menus = [], onOpenArchive, reasonInLine = false }: BulkPanelProps) {
  const section = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const focused = useRef<Element | null>(null);
  const focusBar = (...marks: string[]) => marks.map((mark) => section.current!.querySelector<HTMLElement>(`[data-bar=${mark}]`)).find(Boolean)?.focus();
  useLayoutEffect(() => {
    // Gone: removed, or Undo held in place unseen. The browser then leaves the focus on the page, or still on the hidden button.
    const was = focused.current;
    if (!was || (was.isConnected && !was.classList.contains('invisible'))) return;
    if (document.activeElement === document.body || document.activeElement === was) focusBar('undo', 'count', 'clear');
  });
  // A change was written: Undo is the next step, wherever in the bar (or in a menu that closed) the pick was made.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (outcome?.kind === 'done' && (active === document.body || section.current!.contains(active))) focusBar('undo');
  }, [outcome]);

  const done = doneLine(outcome);
  const problem = outcome && outcome.kind !== 'done' && outcome.kind !== 'undone' ? outcome : null;
  const [seen, setSeen] = useState<BulkOutcome | null>(null);
  const created =
    outcome?.created && !problem && outcome !== seen
      ? outcome.kind === 'done'
        ? `Created ${made(outcome.created)}.`
        : `The new item ${made(outcome.created)} was kept.`
      : null;

  // How many menus stand in the bar. A new size starts with all of them; each pass that overflows folds one. The number of checked
  // rows is no part of the key: unfolding would close a picker that is open in "More". `tight`: not even the line fits. The bar wraps
  // only where the toolbar it covers is taller than one line.
  const [size, setSize] = useState('');
  useLayoutEffect(() => {
    const el = row.current!;
    const measure = () => setSize(`${el.clientWidth}x${el.clientHeight}`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const shown = count > 0 ? menus.length : 0;
  const key = `${size}|${shown}`;
  const [fit, setFit] = useState({ key, inline: shown, tight: false });
  if (fit.key !== key) setFit({ key, inline: shown, tight: false });
  useLayoutEffect(() => {
    const el = row.current!;
    if (fit.key !== key || !overflows(el)) return;
    if (fit.inline > 0) setFit({ ...fit, inline: fit.inline - 1 });
    else if (!fit.tight) setFit({ ...fit, tight: true });
  });

  // The report folds to its first line while the focus is on a row it would hide; "Show" opens it again.
  const singleKeys = useSingleKeys();
  const [foldedFor, setFoldedFor] = useState<BulkOutcome | null>(null);
  const folded = problem !== null && foldedFor === problem;
  useEffect(() => {
    if (!problem) return;
    let frame = 0;
    // A frame later the list has scrolled the row into view.
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => over.current && coveredRow(over.current) && setFoldedFor(problem));
    };
    check();
    document.addEventListener('focusin', check);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', check);
    };
  }, [problem]);

  const line = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => setClipped(!!line.current && line.current.scrollHeight > line.current.clientHeight + 1), [done, fit]);
  // Not even the line fits the bar, or not whole: it lies over the column header, so it can be put away like the other notes.
  const tightLine = (fit.tight || clipped) && done !== '' && !problem && outcome !== seen;
  const close = problem ? onDismiss : created || tightLine ? () => setSeen(outcome) : null;
  useEffect(() => {
    if (!close) return;
    // Before the list hears it: the first Escape closes what lies over the list, the next one unchecks. Open menus take their own.
    const escape = (event: KeyboardEvent) => {
      const target = event.target as Element;
      if (event.key !== 'Escape' || !(target === document.body || section.current!.contains(target) || target.closest('[role="grid"]'))) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [close]);

  const archived = outcome?.kind === 'done' ? outcome.archived : undefined;
  const openArchive = archived !== undefined && onOpenArchive && (
    <Button appearance="link" size="small" className="shrink-0 pointer-coarse:min-h-11" onClick={() => onOpenArchive(archived)}>
      Open archive
    </Button>
  );
  const note = reasonInLine && done === '' && !fit.tight ? reason : null;
  const off = reason ?? (busy ? BUSY : null);
  const failures = !problem || problem.kind === 'error' ? [] : problem.kind === 'partial' ? [problem.stoppedAt] : problem.failures;
  const textOf = problem?.kind === 'undo-refused' ? undoFailureText : failureText;
  const shared = sharedFailure(failures, textOf);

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
      <div ref={row} className={cn('flex h-full flex-wrap items-center gap-y-[calc(var(--row-height)-1.5rem)] px-2 [align-content:safe_center]', fit.tight ? 'gap-x-1' : 'gap-x-2')}>
        {count > 0 && (
          <span data-bar="count" data-testid="bulk-count" tabIndex={-1} className="shrink-0 rounded-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-focus-ring">
            {count} selected
          </span>
        )}
        <Button size="small" data-bar="clear" title={busy ? BUSY : undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClear}>
          {count > 0 ? 'Clear' : 'Close'}
        </Button>
        {(onUndo || count > 0) && (
          <Button
            size="small"
            icon={Undo2}
            className={onUndo ? undefined : 'invisible'}
            data-bar={onUndo ? 'undo' : undefined}
            data-testid={onUndo ? 'bulk-undo' : undefined}
            title={off ?? undefined}
            aria-disabled={off !== null || undefined}
            onClick={off === null ? onUndo : undefined}
            // Tight, its glyph alone: the count, Clear, Undo and "More" then fit one line.
            // No printed hint: the bar has no room for it without folding a field menu into "More".
            aria-keyshortcuts={onUndo && singleKeys ? 'u' : undefined}
            {...(fit.tight ? { label: 'Undo', title: off ?? 'Undo' } : { children: 'Undo' })}
          />
        )}
        {/* Always there, so its text is announced when it arrives. It takes the room left over, at least that of a short line, in up to two
            lines: no menu moves whatever it says. What does not fit is shown whole over the list. */}
        {/* Tight, it takes no room at all: `relative` or a least width beside `sr-only` would win over it. */}
        <div className={fit.tight ? 'sr-only' : cn('relative flex-1 self-stretch', count > 0 && 'min-w-28')}>
          {/* Out of the flow: the height of its two lines folds no menu. */}
          <div className="absolute inset-0 flex items-center gap-3 leading-tight">
            <Text ref={line} variant="meta" clamp role="status" data-testid="bulk-done">
              {done}
            </Text>
            {note !== null && (
              <Text variant="meta" clamp data-testid="bulk-blocked">
                {note}
              </Text>
            )}
            {!fit.tight && !tightLine && openArchive}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          {menus.slice(0, fit.inline)}
          {fit.inline < shown && (
            <Popover label="More" disabled={off} rows>
              {() => menus.slice(fit.inline)}
            </Popover>
          )}
        </div>
      </div>
      {(problem || created || (reason !== null && note === null) || tightLine) && (
        <div ref={over} className={cn('absolute inset-x-0 top-full z-20 mt-1 grid gap-1 wrap-anywhere', MENU_SURFACE, problem && !folded ? 'gap-2 p-3' : 'px-2')}>
          {(tightLine || created) && (
            <div className="flex items-center justify-between gap-3">
              <div className="grid min-w-0 gap-1">
                {tightLine && (
                  <span aria-hidden>
                    <Text variant="body">{done}</Text>
                  </span>
                )}
                {created && (
                  <Text variant="description" data-testid="bulk-created">
                    {created}
                  </Text>
                )}
              </div>
              {tightLine && openArchive}
              <Button size="small" onClick={() => setSeen(outcome)}>
                Dismiss
              </Button>
            </div>
          )}
          {reason !== null && note === null && !folded && (
            <Text variant="meta" data-testid="bulk-blocked">
              {reason}
            </Text>
          )}
          {problem && (
            <div data-testid="bulk-problem" className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <Alert>{headline(problem)}</Alert>
                <span className="flex shrink-0 gap-2">
                  {folded && (
                    <Button appearance="outline" size="small" onClick={() => setFoldedFor(null)}>
                      Show
                    </Button>
                  )}
                  {problem.kind === 'refused' && problem.again && count > 0 && (
                    <Button appearance="outline" size="small" onClick={onAgain}>
                      Apply again
                    </Button>
                  )}
                  <Button appearance="outline" size="small" onClick={onDismiss}>
                    Dismiss
                  </Button>
                </span>
              </div>
              {!folded && (
                <>
                  {shared !== null && (
                    <Text variant="body" data-testid="bulk-shared">
                      Refused for these {failures.length} items: {shared}
                    </Text>
                  )}
                  {failures.length > 0 && (
                    <ul aria-label="Refused items" tabIndex={0} className="grid max-h-[calc(8*var(--control-height))] auto-rows-max gap-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-focus-ring">
                      {failures.map((failure) => (
                        <li key={failure.id} data-testid="bulk-failure">
                          <Text variant="id" tone="dim">
                            {failure.id}
                          </Text>{' '}
                          {titleOf(failure.id)}
                          {shared === null && `: ${textOf(failure)}`}
                        </li>
                      ))}
                    </ul>
                  )}
                  {problem.created && (
                    <Text variant="description" data-testid="bulk-created">
                      The new item {made(problem.created)} exists.
                    </Text>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
