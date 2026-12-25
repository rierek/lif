import { useRouter } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import type { ItemNav } from '@/components/item-detail/item-link';
import type { Fix } from '@/components/problems/finding-row';
import { ProblemList } from '@/components/problems/problem-list';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import type { ItemAsk } from '@/routes/item-action-flow';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { WRITES_OFF } from '@/lib/connection';
import { heldBack } from '@/lib/held-back';
import { useIntegrity } from '@/lib/integrity-store';
import { fixItem, removeLinks, type Said } from '@/lib/item-commands';
import { noParentReason } from '@/lib/interactions';
import { shortTitle } from '@/lib/palette';
import { describeAll, summary, unlinkPatch, type Context, type Link } from '@/lib/problems';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

/** A finding that stands this long after the answer of its fix takes a press again. */
const AGAIN_MS = 2_000;
/** How many changes the server takes in one call. */
const MAX_CHANGES = 5_000;

type ProblemsViewProps = {
  /** The drawers of the page: a title opens one. */
  sheet: { path: readonly string[]; open: (id: string) => void };
  /** Writes through the page, which says what happened and offers Undo. */
  ask: (ask: ItemAsk) => void;
  onEdit: (id: string) => void;
};

/** The body of `/problems`: the findings of the integrity report with one way out each. The server judges; this only words and writes. */
export default function ProblemsView({ sheet, ask, onEdit }: ProblemsViewProps) {
  const router = useRouter();
  const nav: Pick<ItemNav, 'href' | 'open'> = { href: (to) => router.buildLocation({ to: '.', search: (prev) => ({ ...prev, item: [to] }) }).href, open: sheet.open };
  const { report, error } = useIntegrity();
  const { rows } = useSnapshot();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const writesOff = connection === 'live' ? undefined : WRITES_OFF[connection];
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());

  const context = useMemo<Context>(() => {
    const types = workflow.types;
    return {
      rows,
      takesNoParent: (type) => workflow.ready && noParentReason(type, types) !== undefined,
      allowedParents: (type) => {
        const { allowedParents, rank } = workflow.type(type);
        return allowedParents ?? types.filter((other) => rank !== null && other.rank !== null && other.rank < rank).map((other) => other.name);
      }
    };
  }, [rows, workflow]);
  const problems = useMemo(() => report && describeAll(report.findings, context), [report, context]);
  // Archived items are not in the live rows: their titles come with the report.
  const titles = useMemo(() => new Map(report?.findings.flatMap((finding) => finding.items.map((item) => [item.id, item.title] as const))), [report]);
  const titleOf = (id: string) => rows.get(id)?.title ?? titles.get(id);
  const quoted = (id: string) => {
    const title = titleOf(id);
    return title === undefined ? id : `“${shortTitle(title)}”`;
  };
  // The items whose file the server cannot read: it refuses every write that touches one. A worktree file may be linked to no item.
  const unreadable = useMemo(() => new Set(report?.findings.flatMap((finding) => (finding.rule === 'unreadable-file' && !finding.worktree ? finding.itemIds : []))), [report]);
  const unread = (id: string) => (unreadable.has(id) ? `The file of ${quoted(id)} cannot be read. Resolve it first, see Files.` : undefined);
  const offOf = (owner: string, other?: string) =>
    (rows.has(owner) ? (unread(owner) ?? heldBack(owner)) : `${quoted(owner)} is archived. Unarchive it to change it.`) ?? (other === undefined ? undefined : unread(other));

  const run = (key: string, ids: readonly string[], command: () => Promise<Said>) => {
    setSaving((now) => new Set(now).add(key));
    const free = () =>
      setSaving((now) => {
        const next = new Set(now);
        next.delete(key);
        return next;
      });
    ask({ kind: 'fix', ids, command: () => command().finally(() => setTimeout(free, AGAIN_MS)), opener: document.activeElement as HTMLElement | null });
  };

  const fix = (key: string, what: Fix) => {
    if (what.kind === 'edit') return onEdit(what.id);
    // An error forbids the state it names, so the server refuses to write it back: no Undo.
    const { warning } = problems!.find((problem) => problem.key === key)!.finding;
    const id = what.kind === 'unlink' ? what.link.owner : what.id;
    run(key, [id], () => {
      const row = rows.get(id);
      if (!row) return Promise.resolve({ message: `${quoted(id)} is archived. Unarchive it to change it.` });
      if (what.kind === 'tag') return fixItem(row, { removeTags: [what.tag] }, `Removed the tag “${what.tag}” from ${quoted(id)}.`);
      if (what.kind === 'unparent') return fixItem(row, { parent: '' }, `Removed the parent of ${quoted(id)}.`);
      const { waiting, blocker, field } = what.link;
      const said =
        field === 'blocking' && !warning ? `${quoted(blocker)} no longer blocks ${quoted(waiting)}.` : `${quoted(waiting)} no longer waits for ${quoted(blocker)}.`;
      return fixItem(row, unlinkPatch(what.link).patch, said, warning ? `${quoted(waiting)} waits for ${quoted(blocker)}.` : undefined);
    });
  };

  const removeAll = (links: Link[]) => {
    // One change for each file, so an item with two such links is written once.
    const changes = new Map<string, { patch: Record<string, string[]>; back: Record<string, string[]>; links: number }>();
    for (const link of links) {
      // One call takes no more files: what stays out is neither written nor counted.
      if (changes.size === MAX_CHANGES && !changes.has(link.owner)) continue;
      const change = changes.get(link.owner) ?? { patch: {}, back: {}, links: 0 };
      change.links++;
      changes.set(link.owner, change);
      const one = unlinkPatch(link);
      for (const side of ['patch', 'back'] as const) for (const [field, ids] of Object.entries(one[side]) as [string, string[]][]) change[side][field] = [...(change[side][field] ?? []), ...ids];
    }
    run('all', [...changes.keys()], () =>
      removeLinks(
        [...changes].flatMap(([id, change]) => {
          const row = rows.get(id);
          return row ? [{ row, ...change }] : [];
        })
      )
    );
  };

  const check = () => {
    if (checking) return;
    setChecking(true);
    // Out of the chunk of the feed, which is there since the first paint: a static import would split that chunk in two.
    void import('@/components/saved-views').then((m) => m.checkIntegrity()).finally(() => setChecking(false));
  };

  return (
    <Stack gap={3} data-problems="">
      <PageHeader
        title="Problems"
        keepTitle
        actions={
          <>
            {report && <Text variant="meta">{summary(report.issueCount, report.warningCount)}</Text>}
            {/* Not `disabled`: the focus stays on it while the check runs. */}
            <Button appearance="outline" aria-disabled={checking || undefined} onClick={check}>
              {checking ? 'Checking…' : 'Check again'}
            </Button>
          </>
        }
      />
      <ProblemList
        problems={problems}
        error={error}
        onRetry={check}
        nav={nav}
        writesOff={writesOff}
        offOf={offOf}
        saving={saving}
        onFix={fix}
        onRemoveAll={removeAll}
        drawerOpen={sheet.path.length > 0}
      />
    </Stack>
  );
}
