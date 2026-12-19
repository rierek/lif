import { Icon } from '@/components/ui/icon';
import { useWorkflow } from '@/lib/workflow';
import { ItemLink, type ItemNav } from './item-link';

/** One related item: its id, title and status; `done` (set for links) strikes a finished one through, `note` follows it, `otherSide` marks a link the other item lists. */
export interface RelatedItem {
  id: string;
  title: string;
  status: string;
  done?: boolean;
  note?: string;
  otherSide?: boolean;
}

type RelationListProps = {
  /** Where an item opens. */
  nav: ItemNav;
  /** The items, in order. */
  entries: readonly RelatedItem[];
  /** The test ID of each row (`child`, `relation`, `blocker`). */
  rowTestId?: string;
  /** The accessible name of the list. */
  label?: string;
};

const OTHER_SIDE = 'Listed on the other item';

/** The status of a related item as its glyph, centred on the first line of the title beside it. */
function StatusIcon({ status }: { status: string }) {
  const entry = useWorkflow().status(status);
  return (
    <span className="flex h-5 shrink-0 items-center">
      <Icon glyph={entry.glyph} tone={entry.color} label={entry.name} data-testid="status" data-known={entry.known} data-color={entry.color} />
    </span>
  );
}

/** Related items as rows: the status glyph and the title as a link, which gets the room (two lines at most, the full title in the tooltip). */
export function RelationList({ nav, entries, rowTestId, label }: RelationListProps) {
  return (
    <ul aria-label={label}>
      {entries.map((entry) => (
        <li key={entry.id} data-testid={rowTestId} data-done={entry.done} className="flex items-start gap-2 py-1">
          <StatusIcon status={entry.status} />
          <ItemLink nav={nav} id={entry.id} title={entry.title}>
            {entry.done === undefined ? entry.title : <span className={entry.done ? 'text-text-muted line-through' : undefined}>{entry.title}</span>}
          </ItemLink>
          {entry.note && <span className="shrink-0 text-xs text-text-muted">{entry.note}</span>}
          {entry.otherSide === true && (
            <svg
              role="img"
              aria-label={OTHER_SIDE}
              data-testid="listed-other"
              viewBox="0 0 16 16"
              className="mt-1 size-3.5 shrink-0 text-text-muted"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <title>{OTHER_SIDE}</title>
              <path d="M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3" />
            </svg>
          )}
        </li>
      ))}
    </ul>
  );
}
