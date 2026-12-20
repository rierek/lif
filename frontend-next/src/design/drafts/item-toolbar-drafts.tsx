import { ChevronDown, CirclePlay, Columns3, List, ListTree } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { EMPTY_STATE, toTableView, type DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar, type DataViewToolbarLabels } from '@/components/data-view-toolbar/data-view-toolbar';
import { clearFilters, isFiltered } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { ViewSettingsMenu } from '@/components/find/view-settings-menu';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { HelpDialog } from '@/components/shell/help-dialog';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';

// Three looks of the one item toolbar (plan 21.2, 21.4, 21.6). Each composes the real parts: the FEK DataViewToolbar (Search, Filter, Sort,
// chips), Button, DropdownMenu and ViewSettingsMenu. Only the Ready toggle, the view menu and the Blocked and Blocking filter fields are
// draft code; nothing here reaches the app.

export type Look = 'A' | 'B' | 'C';
export type View = 'list' | 'roadmap' | 'board';

const wf = buildWorkflow(workflow);
const byId = new Map(items.map((row) => [row.id, row]));
const open = (id: string) => {
  const row = byId.get(id);
  return row !== undefined && !wf.status(row.status).archive;
};
const isBlocked = (row: Row) => row.blockedByIds.some(open);
const isBlocking = (row: Row) => row.blockingIds.some(open);
const isContainer = (row: Row) => {
  const rank = wf.type(row.type).rank;
  return rank !== null && rank >= 1 && rank <= 3;
};
const hasDoneAncestor = (row: Row): boolean => {
  const parent = row.parentId === null ? undefined : byId.get(row.parentId);
  return parent !== undefined && (wf.status(parent.status).archive || hasDoneAncestor(parent));
};

/**
 * Ready by the rule of `lif list --ready` and `lif next` (pkg/itemgraph/filters.go ApplyReadyFilter): not blocked by an open item, status
 * not in-progress, not draft, not an archive status, no done ancestor, no container type (rank 1 to 3).
 */
// ponytail: blocked means an open blocker on the item itself; the CLI also reads blockers of ancestors. The build (beans-c7fv) pins parity.
// The open statuses other than the default one (todo) are in-progress and draft, the two the CLI excludes.
const NOT_READY_STATUS = new Set(wf.statuses.filter((s) => !s.archive && s.name !== wf.defaults.status).map((s) => s.name));
export const isReady = (row: Row) => !isBlocked(row) && !NOT_READY_STATUS.has(row.status) && !wf.status(row.status).archive && !hasDoneAncestor(row) && !isContainer(row);

const yesNo = (on: boolean) => [on ? 'Yes' : 'No'];
const flag = (id: string, title: string, of: (row: Row) => boolean): Column<Row> => ({ id, title, order: ['Yes', 'No'], value: (r) => yesNo(of(r))[0], facet: (r) => yesNo(of(r)) });

/** The Filter fields of the items page, plus Blocked and Blocking as fields with Yes and No (they leave the bar). */
const columns: Column<Row>[] = findColumns(wf, ['web', 'design']);
columns.splice(4, 0, flag('blocked', 'Blocked', isBlocked), flag('blocking', 'Blocking', isBlocking));

/** Ready is on (a ready item cannot be blocked, so the Blocking field carries the example), the status and Blocking fields set. */
const START: DataViewState = { ...EMPTY_STATE, facets: { status: { include: [wf.defaults.status], exclude: [] }, blocking: { include: ['Yes'], exclude: [] } } };

const labels = (filtered: boolean): Partial<DataViewToolbarLabels> => ({
  search: 'Search items',
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} items`)
});

const TABLE = { columns: itemTableColumns(wf, NO_BLOCKED), view: toTableView(EMPTY_STATE), onView: () => {} };

const VIEWS = [
  { value: 'list', name: 'List', glyph: List },
  { value: 'roadmap', name: 'Roadmap', glyph: ListTree },
  { value: 'board', name: 'Board', glyph: Columns3 }
] as const;

/** The on state of a toggle button: the accent tint, a ring (colour alone is too faint for 1.4.11) and `aria-pressed`. */
const TINT = 'data-pressed:bg-brand-soft data-pressed:text-brand data-pressed:ring-1 data-pressed:ring-inset data-pressed:ring-brand data-pressed:hover:bg-brand-soft data-pressed:hover:text-brand';

/** A thin line between groups; on a phone the bar wraps and gives it up. */
function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border @max-md:hidden" />;
}

interface ReadyToggleProps {
  on: boolean;
  onChange: (on: boolean) => void;
  look: Look;
}

/** The one-click quick filter. A and B show the glyph and the word; C shows the word alone, as a member of the Filter and Sort group. */
function ReadyToggle({ on, onChange, look }: ReadyToggleProps) {
  const props = { label: 'Ready', 'aria-pressed': on, 'data-pressed': on || undefined, onClick: () => onChange(!on), appearance: look === 'B' ? ('outline' as const) : ('ghost' as const), className: TINT };
  return look === 'C' ? <Button {...props}>Ready</Button> : <Button {...props} icon={CirclePlay}>Ready</Button>;
}

interface ViewMenuProps {
  value: View;
  onChange: (view: View) => void;
  look: Look;
}

/** The view as one labelled dropdown button: the current view's glyph and name, a chevron. A pick closes the menu. */
function ViewMenu({ value, onChange, look }: ViewMenuProps) {
  const [shown, setShown] = useState(false);
  const current = VIEWS.find((v) => v.value === value)!;
  return (
    <DropdownMenu open={shown} onOpenChange={setShown}>
      <DropdownMenuTrigger
        render={
          <Button icon={current.glyph} label={`View: ${current.name}`} appearance={look === 'B' ? 'outline' : 'ghost'} className="data-popup-open:bg-inset">
            {current.name}
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          label="View"
          value={value}
          onValueChange={(next) => {
            onChange(next as View);
            setShown(false);
          }}
        >
          {VIEWS.map((view) => (
            <DropdownMenuRadioItem key={view.value} value={view.value}>
              {view.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One bar in one look, with its own state: click, type and open it. `start` is the view it opens with. */
export function ToolbarDraft({ look, start }: { look: Look; start: View }) {
  const [view, setView] = useState(start);
  const [ready, setReady] = useState(true);
  const [state, setState] = useState(START);
  const [help, setHelp] = useState(false);
  const rows = useMemo(() => (ready ? items.filter(isReady) : items), [ready]);
  const filtered = ready || isFiltered(state);
  const divider = look === 'B' ? null : <Divider />;
  const toggle = <ReadyToggle on={ready} onChange={setReady} look={look} />;
  const settings =
    view === 'list' ? (
      <ViewSettingsMenu key={view} columns={TABLE} />
    ) : (
      <ViewSettingsMenu
        key={view}
        options={[
          { label: 'Hide done', checked: false, onChange: () => {} },
          { label: 'Fold completed runs', checked: false, onChange: () => {} }
        ]}
      />
    );
  const after: ReactNode = (
    <>
      {divider}
      <ViewMenu value={view} onChange={setView} look={look} />
      {divider}
      {settings}
      <HelpDialog open={help} onOpenChange={setHelp} />
    </>
  );
  return (
    <DataViewToolbar
      state={state}
      onChange={setState}
      columns={columns}
      rows={rows}
      total={items.length}
      labels={labels(filtered)}
      compact
      active={filtered}
      clear={(next) => {
        setReady(false);
        return clearFilters(next);
      }}
      menu={look === 'C' ? toggle : undefined}
      extra={look === 'C' ? undefined : (
        <>
          {divider}
          {toggle}
        </>
      )}
      after={after}
    />
  );
}
