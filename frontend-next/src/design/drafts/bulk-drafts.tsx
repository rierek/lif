import { useState, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { ChevronDown, Undo2 } from 'lucide-react';
import { Combobox } from '@/components/combobox/combobox';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { GroupLabel } from '@/components/ui/group-label';
import { Icon } from '@/components/ui/icon';
import { MENU_FOOTER, MENU_HEADING, MENU_ROW, MENU_SURFACE } from '@/components/ui/menu-surface';
import { Text } from '@/components/ui/text';
import { TreeGrid } from '@/components/ui/tree-grid';
import { cn } from '@/lib/utils';
import { groupByStatus, useWorkflow } from '@/lib/workflow';
import { items } from '@/testing/items';

// Draft-only parts for the bulk questions (beans-d3bc, package D; desktop only). They compose the real grid row, group label, checkbox,
// dropdown menu and combobox. A change here is pretended: it sets the result line, nothing is written.

export type BoxesLook = 'none' | 'always' | 'hover';
export type BarLook = 'above' | 'floating';

/** The rows of the sample list: eleven items in four statuses. */
const ROWS = items.filter((row) => ['demo-f004', 'demo-f005', 'demo-t006', 'demo-t007', 'demo-b008', 'demo-t009', 'demo-t010', 'demo-f011', 'demo-t012', 'demo-t013', 'demo-t015'].includes(row.id));
type Row = (typeof ROWS)[number];
const TAGS = ['web', 'design', 'a11y', 'release'];
const none = () => {};
const count = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

export interface Failure {
  id: string;
  title: string;
  message: string;
}
/** What the last bulk change did. */
export type Report =
  | { kind: 'done'; count: number; created?: string }
  | { kind: 'undone'; count: number }
  | { kind: 'refused'; failures: Failure[] }
  | { kind: 'partial'; changed: number; notChanged: number; stopped: Failure };

export const REFUSED: Report = {
  kind: 'refused',
  failures: [
    { id: 'demo-t010', title: 'Render the token table from the CSS custom properties', message: 'It would block its own parent.' },
    { id: 'demo-t013', title: 'Group the facets by what they narrow', message: 'Blocked by this item already.' }
  ]
};
export const PARTIAL: Report = { kind: 'partial', changed: 1, notChanged: 2, stopped: { id: 'demo-b008', title: 'The focus ring of a row has too little contrast on the dark theme', message: 'The item changed on disk.' } };

/** The result line of the bar: a success is a polite status, a refusal or a stop an alert with what happened to each item. */
function ReportLine({ report, onDismiss }: { report: Report | null; onDismiss: () => void }) {
  const failed = ({ id, title, message }: Failure) => (
    <li key={id}>
      <Text variant="id" tone="dim">
        {id}
      </Text>{' '}
      {title}: {message}
    </li>
  );
  return (
    <div className="basis-full">
      <Text variant="body" role="status">
        {report?.kind === 'done' && (report.count === 0 ? 'Nothing to change' : `Changed ${count(report.count)}`)}
        {report?.kind === 'undone' && `Undone ${count(report.count)}`}
      </Text>
      {report?.kind === 'done' && report.created && <Text variant="description"> Created {report.created}.</Text>}
      {report && (report.kind === 'refused' || report.kind === 'partial') && (
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-1">
            <Alert>{report.kind === 'refused' ? 'Nothing was changed.' : `Changed ${count(report.changed)}, then stopped. ${count(report.notChanged)} not changed.`}</Alert>
            <ul className="ml-5.5 grid gap-0.5">{report.kind === 'refused' ? report.failures.map(failed) : failed(report.stopped)}</ul>
          </div>
          <span className="flex shrink-0 gap-1">
            {report.kind === 'refused' && (
              <Button appearance="link" size="small" onClick={none}>
                Apply again
              </Button>
            )}
            <Button appearance="link" size="small" onClick={onDismiss}>
              Dismiss
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}

interface Pretend {
  /** A change was made to `rows` checked items. */
  done: (created?: string) => void;
}

/** The popover that holds a search and a list of the tags or links on the checked items, under the button that names it. */
function PopoverMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <Button appearance="outline" size="small">
            {label}
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup aria-label={label} className={cn('grid w-72 max-w-[calc(100vw-1rem)] gap-0.5', MENU_SURFACE)}>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** One row of a popover: a button on the menu row look, its name and, at the end, the number of checked items it concerns. */
function RowButton({ children, number, onClick }: { children: ReactNode; number?: number; onClick: () => void }) {
  return (
    <Button appearance="ghost" className={cn(MENU_ROW, 'justify-start')} onClick={onClick}>
      <span className="flex-1">{children}</span>
      {number !== undefined && <Text variant="meta">{number}</Text>}
    </Button>
  );
}

function ValueMenu({ label, values, pretend }: { label: string; values: readonly string[]; pretend: Pretend }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button appearance="outline" size="small">
            {label}
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        {values.map((value) => (
          <DropdownMenuItem key={value} onClick={() => pretend.done()}>
            {value}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TagsMenu({ pretend }: { pretend: Pretend }) {
  return (
    <PopoverMenu label="Tags">
      <span className={MENU_HEADING}>Add a tag</span>
      <Combobox<string>
        aria-label="Add a tag to the checked items"
        placeholder="Tag name"
        items={TAGS}
        value={null}
        onValueChange={() => pretend.done()}
        itemLabel={(tag) => tag}
        itemKey={(tag) => tag}
        onCreate={() => pretend.done()}
        labels={{ create: (text) => `Add “${text}” as a new tag` }}
      />
      <span className={MENU_HEADING}>Remove a tag</span>
      {TAGS.slice(0, 2).map((tag, index) => (
        <RowButton key={tag} number={2 - index} onClick={() => pretend.done()}>
          {tag}
        </RowButton>
      ))}
    </PopoverMenu>
  );
}

function ParentMenu({ pretend }: { pretend: Pretend }) {
  const parents = items.filter((row) => ['demo-e002', 'demo-e003', 'demo-f004', 'demo-f005', 'demo-e014'].includes(row.id));
  return (
    <PopoverMenu label="Parent">
      <Combobox
        aria-label="Parent of the checked items"
        placeholder="Search for a parent"
        items={parents}
        value={null}
        onValueChange={() => pretend.done()}
        itemLabel={(row) => row.title}
        itemKey={(row) => row.id}
        itemDetail={(row) => row.id}
        onCreate={(text) => pretend.done(`demo-n001 “${text}”`)}
        labels={{ create: (text) => `Create “${text}” as feature` }}
      />
      <span className={MENU_FOOTER}>
        <RowButton onClick={() => pretend.done()}>No parent</RowButton>
      </span>
    </PopoverMenu>
  );
}

function LinkMenu({ label, pretend }: { label: string; pretend: Pretend }) {
  return (
    <PopoverMenu label={label}>
      <span className={MENU_HEADING}>Add</span>
      <Combobox
        aria-label={`Add to ${label} of the checked items`}
        placeholder="Search for an item"
        items={ROWS}
        value={null}
        onValueChange={() => pretend.done()}
        itemLabel={(row) => row.title}
        itemKey={(row) => row.id}
        itemDetail={(row) => row.id}
      />
      <span className={MENU_HEADING}>Remove</span>
      <RowButton number={2} onClick={() => pretend.done()}>
        {ROWS[8]!.title}
      </RowButton>
    </PopoverMenu>
  );
}

/** The bar: the count, Clear, Undo and the menus, and under them what the last change did. */
function BulkBar({ look, checked, report, undoable, onClear, onUndo, onDismiss, pretend }: { look: BarLook; checked: number; report: Report | null; undoable: boolean; onClear: () => void; onUndo: () => void; onDismiss: () => void; pretend: Pretend }) {
  const workflow = useWorkflow();
  return (
    <section
      aria-label="Bulk changes"
      className={cn(
        'flex flex-wrap items-center gap-2 px-3 py-2 text-sm text-text',
        look === 'above' ? 'mb-2 rounded-md border border-border bg-inset' : cn('sticky bottom-3 mx-auto mt-3 w-fit max-w-full', MENU_SURFACE, 'p-2')
      )}
    >
      <Text variant="label" tabIndex={-1}>
        {checked} selected
      </Text>
      <Button appearance="link" size="small" onClick={onClear}>
        Clear
      </Button>
      {undoable && (
        <Button appearance="link" size="small" icon={Undo2} onClick={onUndo}>
          Undo
        </Button>
      )}
      <ValueMenu label="Status" values={workflow.statuses.filter((status) => !status.archive).map((status) => status.name)} pretend={pretend} />
      <ValueMenu label="Type" values={workflow.types.map((type) => type.name)} pretend={pretend} />
      <ValueMenu label="Priority" values={workflow.priorities.map((priority) => priority.name)} pretend={pretend} />
      <TagsMenu pretend={pretend} />
      <ParentMenu pretend={pretend} />
      <LinkMenu label="Blocked by" pretend={pretend} />
      <LinkMenu label="Blocking" pretend={pretend} />
      <ReportLine report={report} onDismiss={onDismiss} />
    </section>
  );
}

/** One box of a row. In the hover look it is there for the pointer, the keyboard and once any item is checked, and is hidden from the eye otherwise. */
function Box({ look, any, label, checked, indeterminate, onChange }: { look: BoxesLook; any: boolean; label: string; checked: boolean; indeterminate?: boolean; onChange: (checked: boolean) => void }) {
  const hidden = look === 'hover' && !any && !checked;
  return (
    <span className={hidden ? 'sr-only group-hover/row:not-sr-only group-focus-within/row:not-sr-only' : undefined}>
      <Checkbox label={label} checked={checked} indeterminate={indeterminate} onCheckedChange={onChange} />
    </span>
  );
}

interface StageProps {
  boxes: BoxesLook;
  bar?: BarLook;
  /** The IDs checked when the stage opens. */
  start?: readonly string[];
  report?: Report | null;
}

/** The items grouped by status with the boxes, the select-all box and the bar of one look, as one clickable stage. */
export function BulkStage({ boxes, bar = 'above', start = [], report: first = null }: StageProps) {
  const workflow = useWorkflow();
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set(start));
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [report, setReport] = useState<Report | null>(first);
  const [undoable, setUndoable] = useState(first?.kind === 'done');
  const sections = groupByStatus(workflow, ROWS).filter((section) => section.rows.length > 0);
  const toggle = (rows: readonly Row[], on: boolean) =>
    setChecked((previous) => {
      const next = new Set(previous);
      for (const row of rows) (on ? next.add(row.id) : next.delete(row.id));
      return next;
    });
  const pretend: Pretend = {
    done: (created) => {
      setReport({ kind: 'done', count: checked.size, created });
      setUndoable(true);
    }
  };
  const any = checked.size > 0;
  const showBar = boxes !== 'none' && (any || report !== null);
  const barNode = showBar && (
    <BulkBar
      look={bar}
      checked={checked.size}
      report={report}
      undoable={undoable}
      onClear={() => setChecked(new Set())}
      onUndo={() => {
        setReport({ kind: 'undone', count: checked.size });
        setUndoable(false);
      }}
      onDismiss={() => setReport(null)}
      pretend={pretend}
    />
  );
  return (
    <div className="h-[34rem] max-w-5xl overflow-y-auto rounded-md border border-border bg-canvas p-3">
      {bar === 'above' && barNode}
      {boxes === 'always' && (
        <div className="flex h-8 items-center border-b border-border pl-3">
          <Checkbox label="Select all" checked={checked.size === ROWS.length} indeterminate={any && checked.size < ROWS.length} onCheckedChange={(on) => toggle(ROWS, on)}>
            Select all ({ROWS.length})
          </Checkbox>
        </div>
      )}
      <TreeGrid label="Items">
        {sections.flatMap((section) => {
          const open = !folded.has(section.status.name);
          const inGroup = section.rows.filter((row) => checked.has(row.id)).length;
          return [
            <GridRow
              key={section.status.name}
              section
              onOpen={() =>
                setFolded((previous) => {
                  const next = new Set(previous);
                  if (!next.delete(section.status.name)) next.add(section.status.name);
                  return next;
                })
              }
            >
              {boxes !== 'none' && (
                <GridCell width="toggle" ownsClicks>
                  <Box look={boxes} any={any} label={`Select all ${section.status.name}`} checked={inGroup === section.rows.length} indeterminate={inGroup > 0 && inGroup < section.rows.length} onChange={(on) => toggle(section.rows, on)} />
                </GridCell>
              )}
              <GridCell width="fill">
                <GroupLabel count={section.rows.length} expanded={open}>
                  <StatusLabel status={section.status.name} />
                </GroupLabel>
              </GridCell>
            </GridRow>,
            ...(open
              ? section.rows.map((row) => (
                  <GridRow key={row.id} onOpen={none}>
                    {boxes !== 'none' && (
                      <GridCell width="toggle" ownsClicks>
                        <Box look={boxes} any={any} label={`Select ${row.title}`} checked={checked.has(row.id)} onChange={(on) => toggle([row], on)} />
                      </GridCell>
                    )}
                    <GridCell width="glyph">
                      <TypeGlyph type={row.type} />
                    </GridCell>
                    <GridCell width="fill" title={row.title}>
                      {row.title}
                    </GridCell>
                    <GridCell width="id" title={row.id}>
                      <Text variant="id">{row.id}</Text>
                    </GridCell>
                    <GridCell width="status">
                      <StatusLabel status={row.status} />
                    </GridCell>
                    <GridCell width="flag">
                      <BlockedGlyph id={row.id} />
                    </GridCell>
                  </GridRow>
                ))
              : [])
          ];
        })}
      </TreeGrid>
      {bar === 'floating' && barNode}
    </div>
  );
}
