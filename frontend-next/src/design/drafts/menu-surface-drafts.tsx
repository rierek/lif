import { Input } from '@base-ui/react/input';
import { ArrowDown, ArrowUp, Ban, Check, ChevronDown, ChevronLeft, ChevronRight, CircleDot, Construction, Flag, Plus, Search, Shapes, Tag, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import type { Glyph } from '@/lib/glyphs';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';

// The surface of the overlay menus (plan 21.5, beans-hpul): today's look beside two drafts, each on the Filter popover (fields, then the
// values of Status), the Sort popover and the View settings menu. The panels are draft-only replicas on static markup so all four show open
// at once; they use the real Checkbox and Button. Every colour is a token of fek-theme.css; no new shadow.

export type Surface = 'today' | 'S1' | 'S2';

interface Skin {
  /** The new looks add an icon, a marker and a chevron to a field row, a glyph in the search, and a footer instead of Close. */
  rich: boolean;
  panel: string;
  /** The wrapper of the search field and the field itself. */
  searchBox: string;
  searchInput: string;
  row: string;
  /** A row that is no button: a value with its checkbox and count. */
  item: string;
  marker: string;
  heading: string;
  footer: string;
  select: string;
}

const BARE_INPUT = 'min-w-0 flex-1 bg-transparent py-1 text-sm text-text placeholder:text-text-dim focus-visible:outline-none';
const HUE = 'focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus-ring';

const SKINS: Record<Surface, Skin> = {
  // As the popover and the DropdownMenu draw today: the popover surface, p-2 padding, a framed search, bare field names, a Close text button.
  today: {
    rich: false,
    panel: 'flex w-80 max-w-full flex-col gap-2 rounded-md border border-border bg-popover p-2 text-sm text-text shadow-md',
    searchBox: '',
    searchInput:
      'min-h-(--control-height) w-full rounded-md border border-border-strong bg-canvas px-3 text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
    row: 'w-full justify-between gap-6 rounded-md px-2 text-label font-normal text-text hover:bg-inset',
    item: 'flex min-h-(--control-height) items-center justify-between gap-2 rounded-md px-2',
    marker: 'rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-text',
    heading: 'px-2 pt-1 pb-0.5 text-meta text-text-muted',
    footer: '',
    select: 'min-w-0 flex-1 justify-between rounded-md border border-border-strong bg-canvas px-3 font-normal text-text hover:bg-inset'
  },
  // S1: one quiet step above the page (`shell`), a hairline border, the small shadow, 14 px compact rows, a tint highlight, an inset search.
  S1: {
    rich: true,
    panel: 'flex w-72 max-w-full flex-col gap-0.5 rounded-md border border-border bg-shell p-1 text-sm text-text shadow-sm',
    searchBox: `flex items-center gap-2 rounded-sm bg-group px-2 text-text-dim ${HUE}`,
    searchInput: BARE_INPUT,
    row: 'w-full justify-start gap-2 rounded-sm px-2 text-sm font-normal text-text hover:bg-brand-soft hover:text-text focus-visible:bg-brand-soft',
    item: 'flex min-h-(--control-height) items-center justify-between gap-2 rounded-sm px-2 hover:bg-brand-soft',
    marker: 'text-xs font-semibold text-brand tabular-nums',
    heading: 'px-2 pt-1 pb-0.5 text-xs text-text-dim',
    footer: 'mt-0.5 flex border-t border-border pt-0.5',
    select: 'min-w-0 flex-1 justify-between rounded-sm bg-group px-2 font-normal text-text hover:bg-brand-soft hover:text-text'
  },
  // S2: the page tone itself (`canvas`) held by a stronger border; the highlight is a tint with an accent bar at the left edge; angular rows.
  S2: {
    rich: true,
    panel: 'flex w-72 max-w-full flex-col rounded-md border border-border-strong bg-canvas p-1 text-sm text-text shadow-sm',
    searchBox: `flex items-center gap-2 border-b border-border px-2 text-text-dim ${HUE}`,
    searchInput: BARE_INPUT,
    row: 'w-full justify-start gap-2 rounded-none border-l-2 border-transparent px-2 text-sm font-normal text-text hover:border-brand hover:bg-brand-soft hover:text-text focus-visible:border-brand focus-visible:bg-brand-soft',
    item: 'flex min-h-(--control-height) items-center justify-between gap-2 border-l-2 border-transparent px-2 hover:border-brand hover:bg-brand-soft',
    marker: 'border border-border-strong px-1 text-xs tabular-nums text-text',
    heading: 'px-2 pt-2 pb-0.5 text-xs font-semibold tracking-wide text-text-dim uppercase',
    footer: 'mt-1 flex border-t border-border-strong pt-1',
    select: 'min-w-0 flex-1 justify-between rounded-none border-b border-border px-2 font-normal text-text hover:bg-brand-soft hover:text-text'
  }
};

const wf = buildWorkflow(workflow);
const FIELDS: { id: string; title: string; glyph: Glyph; set: number }[] = [
  { id: 'status', title: 'Status', glyph: CircleDot, set: 1 },
  { id: 'type', title: 'Type', glyph: Shapes, set: 0 },
  { id: 'priority', title: 'Priority', glyph: Flag, set: 0 },
  { id: 'tags', title: 'Tags', glyph: Tag, set: 0 },
  { id: 'blocked', title: 'Blocked', glyph: Ban, set: 0 },
  { id: 'blocking', title: 'Blocking', glyph: Construction, set: 1 }
];

/** The panel as a named group: the real menus are popups; these are static copies. */
function Panel({ skin, label, children }: { skin: Skin; label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={skin.panel}>
      {children}
    </div>
  );
}

function SearchField({ skin, label }: { skin: Skin; label: string }) {
  const input = <Input type="search" aria-label={label} placeholder={label} className={skin.searchInput} />;
  return skin.rich ? (
    <div className={skin.searchBox}>
      <Icon glyph={Search} size="small" />
      {input}
    </div>
  ) : (
    input
  );
}

/** Today closes with a Close button; the new looks leave it out (Escape, a click outside and the trigger close a menu) and end on a reset row. */
function Ending({ skin, reset }: { skin: Skin; reset: string }) {
  return skin.rich ? (
    <div className={skin.footer}>
      <Button appearance="ghost" className="w-full justify-start px-2" icon={X}>
        {reset}
      </Button>
    </div>
  ) : (
    <Button appearance="ghost" className="self-end">
      Close
    </Button>
  );
}

function FilterMenu({ skin, start }: { skin: Skin; start: string | null }) {
  const [field, setField] = useState(start);
  const [shown, setShown] = useState<string[]>([wf.defaults.status]);
  const column = FIELDS.find((f) => f.id === field);
  if (column === undefined)
    return (
      <Panel skin={skin} label="Filter">
        <SearchField skin={skin} label="Search fields" />
        <ul aria-label="Fields" className="flex flex-col">
          {FIELDS.map((f) => (
            <li key={f.id}>
              <Button className={skin.row} onClick={() => setField(f.id)}>
                {skin.rich && <Icon glyph={f.glyph} size="small" />}
                <span className={skin.rich ? 'flex-1 text-left' : undefined}>{f.title}</span>
                {f.set > 0 && <span className={skin.marker}>{f.set}</span>}
                {skin.rich && <Icon glyph={ChevronRight} size="small" dim />}
              </Button>
            </li>
          ))}
        </ul>
        <Ending skin={skin} reset="Clear all filters" />
      </Panel>
    );
  const names = wf.statuses.map((s) => s.name);
  const count = (name: string) => items.filter((row) => row.status === name).length;
  return (
    <Panel skin={skin} label={column.title}>
      <div className="flex items-center gap-1">
        <Button icon={ChevronLeft} label="Back to fields" appearance={skin.rich ? 'ghost' : 'outline'} onClick={() => setField(null)} />
        <span className="font-semibold">{column.title}</span>
      </div>
      <SearchField skin={skin} label="Search values" />
      <div className="px-2">
        <Checkbox checked={shown.length === names.length} indeterminate={shown.length > 0 && shown.length < names.length} onCheckedChange={() => setShown(shown.length === names.length ? [] : names)}>
          <span className="font-semibold">All</span>
        </Checkbox>
      </div>
      <ul aria-label={column.title} className="flex flex-col">
        {names.map((name) => (
          <li key={name} className={skin.item}>
            <Checkbox checked={shown.includes(name)} onCheckedChange={(on) => setShown(on ? [...shown, name] : shown.filter((n) => n !== name))}>
              <span className="min-w-0 flex-1 truncate">{name}</span>
            </Checkbox>
            <span aria-hidden className="text-text-muted tabular-nums">
              {count(name)}
            </span>
          </li>
        ))}
      </ul>
      <Ending skin={skin} reset="Show all Status values" />
    </Panel>
  );
}

function SortMenu({ skin }: { skin: Skin }) {
  const keys = [
    { n: 1, field: 'Status', desc: false },
    { n: 2, field: 'Priority', desc: true }
  ];
  const look = skin.rich ? 'ghost' : 'outline';
  return (
    <Panel skin={skin} label="Sort">
      <ol aria-label="Sort" className="flex flex-col gap-1">
        {keys.map((key) => (
          <li key={key.n} aria-label={`Sort key ${key.n}`} className="flex items-center gap-0.5">
            <Button label={`Field of sort key ${key.n}: ${key.field}`} className={skin.select}>
              {key.field}
              <Icon glyph={ChevronDown} size="small" />
            </Button>
            <Button appearance={look} icon={key.desc ? ArrowDown : ArrowUp} label={`Direction of sort key ${key.n}: ${key.desc ? 'descending' : 'ascending'}`} />
            <Button appearance={look} icon={X} label={`Remove sort key ${key.n}`} />
          </li>
        ))}
      </ol>
      <div className={skin.rich ? skin.footer : undefined}>
        <Button appearance={look} icon={Plus} className={skin.rich ? 'w-full justify-start px-2' : undefined}>
          Add sort key
        </Button>
      </div>
      {!skin.rich && (
        <Button appearance="ghost" className="self-end">
          Close
        </Button>
      )}
    </Panel>
  );
}

const COLUMNS = ['Status', 'Type', 'Priority', 'Title', 'Tags', 'Updated'];

/** The "Columns" group of View settings: a checked item shows a check at its end; a click flips it and the menu stays open. */
function ViewSettingsMenu({ skin }: { skin: Skin }) {
  const [on, setOn] = useState(['Status', 'Type', 'Priority', 'Title']);
  const panel = skin.rich ? skin.panel : 'flex min-w-40 flex-col rounded-md border border-border bg-popover p-1 text-text shadow-md';
  return (
    <div role="menu" aria-label="View settings" className={panel}>
      <div role="group" aria-label="Columns">
        <div role="presentation" className={skin.heading}>
          Columns
        </div>
        {COLUMNS.map((name) => {
          const checked = on.includes(name);
          return (
            <Button
              key={name}
              role="menuitemcheckbox"
              aria-checked={checked}
              onClick={() => setOn(checked ? on.filter((n) => n !== name) : [...on, name])}
              className={`${skin.row} justify-between`}
            >
              {name}
              <span className={checked ? 'flex' : 'invisible flex'}>
                <Icon glyph={Check} size="small" />
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}

const STAGES = ['Filter: fields', 'Filter: Status values', 'Sort', 'View settings'] as const;

/** The four menus open in one look, on a page-tone ground so the surface step above the page shows. */
export function MenuSurfaceDraft({ surface }: { surface: Surface }) {
  const skin = SKINS[surface];
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(19rem,1fr))] items-start gap-6 rounded-md bg-canvas p-4">
      {STAGES.map((stage) => (
        <section key={stage} aria-label={stage} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-muted">{stage}</h3>
          {stage === 'Filter: fields' && <FilterMenu skin={skin} start={null} />}
          {stage === 'Filter: Status values' && <FilterMenu skin={skin} start="status" />}
          {stage === 'Sort' && <SortMenu skin={skin} />}
          {stage === 'View settings' && <ViewSettingsMenu skin={skin} />}
        </section>
      ))}
    </div>
  );
}
