import { useEffect, useRef, type MouseEvent } from 'react';
import type { ItemNav } from '@/components/item-detail/item-link';
import { FindingGroup } from '@/components/problems/finding-group';
import type { Fix } from '@/components/problems/finding-row';
import { LoadingNote } from '@/components/ui/loading-note';
import { WRITES_OFF } from '@/lib/connection';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { dialogOpen } from '@/lib/use-shortcuts';
import { grouped, nextKey, type Link, type Problem } from '@/lib/problems';

/** How long an undone row may take to come back before the page title takes the focus. */
const RESTORE_MS = 2_000;

type ProblemListProps = {
  /** The findings in the order of the server; `undefined` before the first report. */
  problems: readonly Problem[] | undefined;
  /** Why the last check did not run. */
  error?: string;
  /** "Try again" after a failed check. */
  onRetry: () => void;
  /** Where a linked title opens. */
  nav: Pick<ItemNav, 'href' | 'open'>;
  /** Why nothing can be written now (offline, read-only): said once, and the rows recede. */
  writesOff?: string;
  /** Why a fix takes no press now: the item whose file it writes (archived, held back), or `other`, the far end of its link. */
  offOf: (owner: string, other?: string) => string | undefined;
  /** The keys of the rows whose write is on the way; `all` for "Remove all". */
  saving: ReadonlySet<string>;
  /** An Undo brought this row back (a new object each time): its button takes the focus, else the page title. */
  restored?: { key: string };
  /** A row asks for its fix. */
  onFix: (key: string, fix: Fix) => void;
  /** "Remove all" was pressed, with the links it counts. */
  onRemoveAll: (links: Link[]) => void;
  /** The drawer or form a row opened is open. Once it closes, the focus returns. */
  drawerOpen: boolean;
};

/**
 * The findings by errors and warnings, then by group, with every state of the page: checking, nothing wrong, the check not run, writes
 * off. A group shows its first rows and more on a press. The focus goes to the next row when the one it is on leaves.
 */
export function ProblemList({ problems, error, onRetry, nav, writesOff, offOf, saving, restored, onFix, onRemoveAll, drawerOpen }: ProblemListProps) {
  const root = useRef<HTMLDivElement>(null);
  // Where the person was: the row, the control in it and the order the rows stood in then.
  const last = useRef<{ key: string; control: HTMLElement; order: string[] } | null>(null);

  const remember = (event: MouseEvent<HTMLElement>) => {
    const control = (event.target as HTMLElement).closest<HTMLElement>('button, a');
    // A button of a group ("Remove all") belongs to no row: the first row of its group stands for it.
    const key = (control?.closest<HTMLElement>('[data-problem]') ?? control?.closest('section')?.querySelector<HTMLElement>('[data-problem]'))?.dataset.problem;
    if (control && key !== undefined) last.current = { key, control, order: [...root.current!.querySelectorAll<HTMLElement>('[data-problem]')].map((row) => row.dataset.problem!) };
  };
  const rows = () => new Map([...root.current!.querySelectorAll<HTMLElement>('[data-problem]')].map((row) => [row.dataset.problem!, row]));
  /** The control the person left, else a button of the next row, else the page title. */
  const giveBack = () => {
    const was = last.current;
    if (!was || !root.current) return;
    if (was.control.isConnected && !was.control.matches(':disabled')) return was.control.focus();
    const now = rows();
    const next = now.has(was.key) ? was.key : nextKey(was.order, new Set(now.keys()), was.key);
    const target = next === undefined ? undefined : now.get(next)!.querySelector<HTMLElement>('button:not(:disabled)') ?? now.get(next)!.querySelector<HTMLElement>('a');
    if (target) return target.focus();
    focusTitle();
  };

  const focusTitle = () => {
    const title = document.querySelector<HTMLElement>('main h1');
    if (title) title.tabIndex = -1;
    title?.focus();
  };

  // The restored row comes with the next report, its button a moment later: looked for after every render until then.
  const wanted = useRef<{ key: string }>(undefined);
  useEffect(() => {
    if (!restored) return;
    wanted.current = restored;
    const timer = setTimeout(() => {
      if (wanted.current !== restored) return;
      wanted.current = undefined;
      if (document.activeElement === document.body) focusTitle();
    }, RESTORE_MS);
    return () => clearTimeout(timer);
  }, [restored]);
  useEffect(() => {
    const button = wanted.current && root.current && rows().get(wanted.current.key)?.querySelector<HTMLElement>('button:not(:disabled)');
    if (!button) return;
    wanted.current = undefined;
    button.focus();
  });

  // "Try again" goes with the failure it was for: after a press on it the focus goes to the first row, else to the page title. A
  // report that clears the failure by itself moves nothing.
  const retried = useRef(false);
  const retry = () => {
    retried.current = true;
    onRetry();
  };
  useEffect(() => {
    if (error !== undefined || !retried.current) return;
    retried.current = false;
    if (document.activeElement !== document.body) return;
    const first = root.current?.querySelector<HTMLElement>('[data-problem] button:not(:disabled), [data-problem] a');
    if (first) first.focus();
    else focusTitle();
  }, [error]);

  const open = useRef(drawerOpen);
  useEffect(() => {
    const closed = open.current && !drawerOpen;
    open.current = drawerOpen;
    // A frame later: the closing drawer lets the focus go first.
    if (closed) requestAnimationFrame(giveBack);
  }, [drawerOpen]);
  // The row of the pressed button leaves with the report that no longer has its finding.
  useEffect(() => {
    const was = last.current;
    if (!was || drawerOpen || !root.current || rows().has(was.key)) return;
    let frame = 0;
    const back = () => {
      // The palette of a step keeps the focus until it has closed, however long it stays.
      if (dialogOpen(true)) return void (frame = requestAnimationFrame(back));
      if (document.activeElement === document.body || !document.activeElement?.isConnected) giveBack();
      last.current = null;
    };
    back();
    return () => cancelAnimationFrame(frame);
  }, [problems]);
  // A button lets the focus go while its write is on the way. Once the write has ended (a refusal keeps the row), it comes back.
  useEffect(() => {
    const was = last.current;
    if (!was || drawerOpen || (was.control.isConnected && was.control.matches(':disabled'))) return;
    if (document.activeElement === document.body) giveBack();
  }, [saving]);

  return (
    <Stack gap={4} ref={root} onClickCapture={remember}>
      {error !== undefined && (
        <Alert appearance="banner" actions={<Button appearance="outline" onClick={retry}>Try again</Button>}>The check did not run.</Alert>
      )}
      {/* A lost connection is said by the page (ConnectionNote); this line is for a server that refuses writes. */}
      {writesOff && writesOff !== WRITES_OFF.stale && <Text variant="description">{writesOff}</Text>}
      {problems === undefined ? (
        error === undefined && (
          <LoadingNote what="the findings" />
        )
      ) : problems.length === 0 ? (
        <EmptyState title="No problems" message="Nothing is wrong with the items and their links." />
      ) : (
        [false, true].map((warning) => {
          const groups = grouped(problems, warning);
          return (
            groups.length > 0 && (
              // A step above the group heads, so that the start of the warnings is easy to find.
              <Section key={String(warning)} title={warning ? 'Warnings' : 'Errors'} level="part">
                {groups.map((entry) => (
                  <FindingGroup
                    key={entry.group}
                    {...entry}
                    nav={nav}
                    writesOff={writesOff}
                    offOf={offOf}
                    saving={saving}
                    onFix={onFix}
                    onRemoveAll={onRemoveAll}
                  />
                ))}
              </Section>
            )
          );
        })
      )}
    </Stack>
  );
}
