import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ItemNav } from '@/components/item-detail/item-link';
import { FindingRow, type Fix } from '@/components/problems/finding-row';
import { Button } from '@/components/ui/button';
import { List } from '@/components/ui/list';
import { Section } from '@/components/ui/section';
import { Text } from '@/components/ui/text';
import type { Group, Link, Problem } from '@/lib/problems';

/** A group shows this many rows before "Show all". */
const FIRST = 10;
/** And at most this many more per press. */
const STEP = 100;

type FindingGroupProps = {
  /** The name of the group. */
  group: Group;
  /** The findings of the group, in the order of the server. */
  problems: readonly Problem[];
  /** Where a linked title opens. */
  nav: Pick<ItemNav, 'href' | 'open'>;
  /** Why nothing can be written now: the rows recede and no button takes a press. */
  writesOff?: string;
  /** Why a fix takes no press now: the item whose file it writes (archived, held back), or `other`, the far end of its link. */
  offOf: (owner: string, other?: string) => string | undefined;
  /** The keys of the rows whose write is on the way; `all` for "Remove all". */
  saving: ReadonlySet<string>;
  /** A row asks for its fix. */
  onFix: (key: string, fix: Fix) => void;
  /** "Remove all" was pressed, with the links it counts. */
  onRemoveAll: (links: Link[]) => void;
};

/** One group of findings under its name and number: its rows, more on a press, and "Remove all" for links that are not needed. */
export function FindingGroup({ group, problems, nav, writesOff, offOf, saving, onFix, onRemoveAll }: FindingGroupProps) {
  // It stays open until the page is left.
  const [count, setCount] = useState(FIRST);
  const root = useRef<HTMLDivElement>(null);
  const more = () => {
    flushSync(() => setCount(count + STEP));
    // The button is gone with the last rows: the focus goes to the first of the new ones.
    if (problems.length <= count + STEP) root.current!.querySelectorAll('[data-problem]')[count]?.querySelector<HTMLElement>('button:not(:disabled), a')?.focus();
  };
  const rest = problems.length - count;
  const offLink = (link: Link) => offOf(link.owner, link.owner === link.waiting ? link.blocker : link.waiting);
  // A link is removable when the item that declares it is live and both ends take a write.
  const removable = problems.flatMap((problem) => (problem.way?.kind === 'unlink' && !offLink(problem.way.link) ? [problem.way.link] : []));
  const offFor = ({ way }: Problem) => {
    if (writesOff) return way?.kind === 'copy' ? undefined : writesOff;
    if (way?.kind === 'unlink') return offLink(way.link);
    // With every link of a loop held, the row says why before the menu opens.
    if (way?.kind === 'loop') {
      const reasons = [...way.links.map(offLink), ...way.moves.map((id) => offOf(id))];
      return reasons.every(Boolean) ? reasons[0] : undefined;
    }
    return way && way.kind !== 'copy' ? offOf(way.id) : undefined;
  };
  return (
    <div ref={root} className="@container">
      <Section title={group} count={problems.length}>
        {group === 'Project settings' && <Text variant="description">A change here shows after the server starts again.</Text>}
        {group === 'Links that are not needed' && removable.length > 1 && (
          <div>
            <Button appearance="outline" disabled={!!writesOff || saving.has('all')} title={writesOff} onClick={() => onRemoveAll(removable)}>
              {saving.has('all') ? 'Removing…' : `Remove all ${removable.length} links`}
            </Button>
          </div>
        )}
        <List label={`${problems[0]?.finding.warning ? 'Warnings' : 'Errors'}: ${group}`}>
          {problems.slice(0, count).map((problem) => (
            <FindingRow
              key={problem.key}
              problem={problem}
              nav={nav}
              off={offFor(problem)}
              offLink={offLink}
              offMove={offOf}
              saving={saving.has(problem.key)}
              dim={!!writesOff}
              onFix={(fix) => onFix(problem.key, fix)}
            />
          ))}
        </List>
        {rest > 0 && (
          <div>
            <Button appearance="link" aria-label={`${rest > STEP ? `Show ${STEP} more` : `Show all ${problems.length}`} in ${group}`} onClick={more}>
              {rest > STEP ? `Show ${STEP} more` : `Show all ${problems.length}`}
            </Button>
          </div>
        )}
      </Section>
    </div>
  );
}
