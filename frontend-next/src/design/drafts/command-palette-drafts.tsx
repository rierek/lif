import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Combobox } from '@base-ui/react/combobox';
import { ArrowLeft, Check, ListTodo, Plus, Search, Trash2, X, type LucideIcon } from 'lucide-react';
import { ItemList } from '@/components/item/item-list';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { AppSettingsMenu } from '@/components/shell/app-settings-menu';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { PageHeader } from '@/components/shell/page-header';
import { Sidebar } from '@/components/shell/sidebar';
import { ConnectionIndicator } from '@/components/connection-indicator';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { MENU_FIELD, MENU_FIELD_INPUT, MENU_HEADING, MENU_ROW, MENU_SURFACE } from '@/components/ui/menu-surface';
import { Text } from '@/components/ui/text';
import { Toast } from '@/components/ui/toast';
import { ToastRegion } from '@/components/ui/toast-region';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { items } from '@/testing/items';

// Draft-only command palette (beans-qa3y, beans-tw1i). It stands on the installed Base UI Combobox and on the menu surface classes; the kit
// part does not exist yet. The stage is the real AppShell with a list. Nothing is written: a change lives in this story only.

export type BoxLook = 'plain' | 'left' | 'middle';
export type PlaceLook = 'centre' | 'third' | 'below';
export type PhoneEntry = 'icon' | 'box' | 'bottom';
export type OrderLook = 'items' | 'actions' | 'mixed';
export type OffLook = 'second' | 'inline' | 'folded';
export type Step = 'status' | 'type' | 'priority' | 'tags' | 'theme';

type Item = (typeof items)[number];

const TARGET = 'demo-t007';
const SELECTION = ['demo-t007', 'demo-t013', 'demo-b008'];
const SHOWN = ['demo-f004', 'demo-t006', 'demo-t007', 'demo-b008', 'demo-f005', 'demo-t013', 'demo-e014', 'demo-m016'];
/** One more row for the search, with the type and the status of a sample row. */
const extra = (id: string, title: string, like: string): Item => ({ ...items.find((row) => row.id === like)!, id, title, tags: [] });
const START: readonly Item[] = [
  ...items.map((row) => (row.id === TARGET ? { ...row, tags: ['web', 'a11y'] } : row)),
  extra('demo-t101', 'Rate limit for the API', 'demo-t013'),
  extra('demo-b102', 'Rate limits per token are not reset at midnight when the server has moved to another time zone', 'demo-b008'),
  extra('demo-t103', 'Show the status in the header of a card', 'demo-t013'),
  extra('demo-b104', 'The status menu stays open after Escape', 'demo-b008')
];
const LIST = [...SHOWN, 'demo-t101', 'demo-b102', 'demo-t103', 'demo-b104'];
const VIEWS = [
  { name: 'Ready', count: 12 },
  { name: 'In progress', count: 4 },
  { name: 'To review', count: 7 },
  { name: 'Roadmap', count: 3 }
];
const STEP_TEXT: Record<Step, { name: string; field: string }> = {
  status: { name: 'Set status', field: 'Choose a status' },
  type: { name: 'Set type', field: 'Choose a type' },
  priority: { name: 'Set priority', field: 'Choose a priority' },
  tags: { name: 'Edit tags', field: 'Add or remove a tag' },
  theme: { name: 'Theme', field: 'Choose a theme' }
};
const STALE = 'The list may be out of date. Changes are paused.';

interface Row {
  id: string;
  name: string;
  /** Other names, found by typing and never shown. */
  other?: string;
  detail?: string;
  keys?: string;
  icon?: LucideIcon;
  item?: Item;
  /** Why it cannot run now: a reason of its own, or `''` under a reason that holds for all. */
  off?: string;
  writes?: boolean;
  check?: boolean;
  /** The word at the end of a row in the mixed list. */
  kind?: string;
  run: () => void;
}

interface Group {
  value: string;
  items: string[];
}

const words = (text: string) => text.toLowerCase().replaceAll(':', '').split(/\s+/).filter(Boolean);
const matches = (text: string, ...names: (string | undefined)[]) => {
  const have = names.join(' ').toLowerCase().replaceAll(':', '');
  return words(text).every((word) => have.includes(word));
};
/** Names that begin with the text first, then those with a word that does, then the rest. */
const rank = (name: string, text: string) => {
  const [first = ''] = words(text);
  const have = name.toLowerCase().replaceAll(':', '');
  return have.startsWith(first) ? 0 : have.includes(` ${first}`) ? 1 : 2;
};

/** The part of a name that matches, marked by weight. */
function Marked({ name, text }: { name: string; text: string }) {
  const found = words(text);
  if (found.length === 0) return name;
  const parts = name.split(new RegExp(`(${found.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i'));
  return parts.map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part));
}

function RowContent({ row, text, off, phone }: { row: Row; text: string; off: OffLook; phone: boolean }) {
  const reason = row.off ? <Text variant="meta">{row.off}</Text> : null;
  const dim = row.off !== undefined;
  const under = reason && (off !== 'inline' || phone);
  return (
    <>
      {row.item ? <TypeGlyph type={row.item.type} /> : row.icon ? <Icon glyph={row.icon} dim={dim} /> : <span aria-hidden className="size-4 shrink-0" />}
      <span className="grid min-w-0 flex-1 py-0.5">
        <span className={cn('line-clamp-2', dim && 'text-text-dim')}>
          <Marked name={row.name} text={text} />
        </span>
        {under && reason}
      </span>
      {reason && !under && reason}
      {row.detail && !reason && <Text variant="meta">{row.detail}</Text>}
      {row.item && (
        <>
          {/* Muted, not faint: faint text on the active row falls under 4.5:1. */}
          {!phone && (
            <Text variant="meta">
              <span className="font-mono whitespace-nowrap">{row.item.id}</span>
            </Text>
          )}
          <StatusLabel status={row.item.status} />
        </>
      )}
      {row.check && <Icon glyph={Check} label="present" />}
      {row.kind && <Text variant="meta">{row.kind}</Text>}
      {row.keys && !phone && !reason && (
        <Text variant="meta">
          <span className="font-mono">{row.keys}</span>
        </Text>
      )}
    </>
  );
}

export interface PaletteStageProps {
  phone?: boolean;
  /** How the entry stands in the header of a desk. */
  box?: BoxLook;
  /** Where the panel opens on a desk. */
  place?: PlaceLook;
  /** How a phone reaches the palette. */
  entry?: PhoneEntry;
  order?: OrderLook;
  off?: OffLook;
  /** The state the story opens in; without `open` the palette is closed. */
  open?: boolean;
  text?: string;
  step?: Step;
  selection?: boolean;
  search?: 'ready' | 'searching' | 'silent';
  stale?: boolean;
  /** The server refuses the next write. */
  refuses?: boolean;
  refused?: boolean;
}

/** The app with the header entry and the palette of one look, as one clickable stage. */
export function PaletteStage({
  phone = false,
  box = 'left',
  place = 'third',
  entry = 'box',
  order = 'actions',
  off = 'inline',
  open: startOpen = false,
  text: startText = '',
  step: startStep,
  selection = false,
  search = 'ready',
  stale = false,
  refuses = false,
  refused: startRefused = false
}: PaletteStageProps) {
  const workflow = useWorkflow();
  const [rows, setRows] = useState(START);
  const [open, setOpen] = useState(startOpen);
  const [text, setText] = useState(startText);
  const [step, setStep] = useState<Step | null>(startStep ?? null);
  // The text and the row from before a step, for the way back.
  const [before, setBefore] = useState<{ text: string; row: string | null }>({ text: '', row: null });
  const [unfolded, setUnfolded] = useState(false);
  const [refused, setRefused] = useState(startRefused);
  // `refuses` turns down one write; "Apply again" sends it, and the next pick goes through.
  const turned = useRef(startRefused);
  const pending = useRef<(() => void) | null>(null);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const [tagNote, setTagNote] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(startOpen);
  // A docs page holds many stages. Only a stage that stands alone, or one a person opened or moved, takes the focus and marks an active
  // row: each active row scrolls itself into view, which would throw the docs page to its end.
  const [live, setLive] = useState(false);
  const alone = () => document.querySelectorAll('[data-palette-stage]').length === 1;
  useEffect(() => {
    if (alone()) setLive(true);
  }, []);

  const targets = rows.filter((row) => (selection ? SELECTION.includes(row.id) : row.id === TARGET));
  const target = targets[0]!;

  const show = (first = '') => {
    setLive(true);
    opener.current = document.activeElement as HTMLElement | null;
    setText(first);
    setStep(null);
    setRefused(false);
    setUnfolded(false);
    setToast(null);
    setOpen(true);
  };
  const close = () => setOpen(false);
  useEffect(() => {
    if (open && live) input.current?.focus();
    if (!open && wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open, step, live]);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || !alone()) return;
      event.preventDefault();
      if (open) close();
      else show();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const say = (title: string) => {
    close();
    setToast({ message: `Draft: “${title}” would open here.` });
  };
  const write = (next: (row: Item) => Item, message: string) => {
    if (refuses && !turned.current) {
      turned.current = true;
      pending.current = () => write(next, message);
      return setRefused(true);
    }
    const ids = new Set(targets.map((row) => row.id));
    const former = rows;
    setRows(rows.map((row) => (ids.has(row.id) ? next(row) : row)));
    close();
    setToast({
      message,
      undo: () => {
        setRows(former);
        setToast({ message: `Restored ${selection ? `${ids.size} items` : `“${target.title}”`}.` });
      }
    });
  };
  const enter = (next: Step, from: string) => {
    setLive(true);
    setBefore({ text, row: from });
    setText('');
    setTagNote('');
    setStep(next);
  };
  const back = () => {
    setLive(true);
    setStep(null);
    setRefused(false);
    setText(before.text);
  };

  const subject = selection ? `${targets.length} items` : `“${target.title}”`;
  const values = (field: 'status' | 'type' | 'priority') =>
    (field === 'status' ? workflow.statuses.filter((entry) => !entry.archive) : field === 'type' ? workflow.types : workflow.priorities).map((entry) => entry.name);
  const valueRow = (field: 'status' | 'type' | 'priority', value: string, name: string): Row => {
    const changes = targets.filter((row) => row[field] !== value).length;
    return {
      id: `${field}:${value}`,
      name,
      writes: true,
      check: !selection && target[field] === value,
      detail: selection ? `changes ${changes} · already ${targets.length - changes}` : target[field] === value ? 'now' : undefined,
      off: selection && changes === 0 ? 'All have it already.' : undefined,
      kind: 'action',
      run: () => (changes === 0 ? close() : write((row) => ({ ...row, [field]: value }), `Set ${field} of ${subject} to ${value}.`))
    };
  };

  const act = (id: string, name: string, more: Partial<Row> = {}): Row => ({ id, name, kind: 'action', run: () => say(name.replace('…', '')), ...more });
  const single: Row[] = [
    act('scope', 'Scope list to item', { other: 'only children focus', off: rows.some((row) => row.parentId === target.id) ? undefined : 'This item has no children.' }),
    act('edit', 'Edit item…', { keys: 'e', other: 'set title description rename', writes: true }),
    act('complete', 'Complete…', { other: 'done finish close', writes: true }),
    act('scrap', 'Scrap…', { other: 'cancel drop', writes: true }),
    act('copy', 'Copy ID', { other: 'yank', run: () => (close(), setToast({ message: `Copied ${target.id}.` })) }),
    act('archive', 'Archive', { writes: true, off: 'Only completed or scrapped items can be archived.' }),
    act('delete', 'Delete…', { keys: 'd', other: 'delete item remove trash', writes: true })
  ];
  const steps: Row[] = [
    act('set-status', 'Set status…', { keys: 's', other: 'change state', detail: selection ? undefined : target.status, writes: true, run: () => enter('status', 'set-status') }),
    act('set-type', 'Set type…', { keys: 't', other: 'change kind', detail: selection ? undefined : target.type, writes: true, run: () => enter('type', 'set-type') }),
    act('set-priority', 'Set priority…', { keys: 'p', other: 'change importance', detail: selection ? undefined : target.priority, writes: true, run: () => enter('priority', 'set-priority') }),
    act('set-parent', 'Move to parent…', { keys: 'a', other: 'set parent', detail: selection ? undefined : rows.find((row) => row.id === target.parentId)?.title, writes: true }),
    act('tags', 'Edit tags…', { keys: 'g', other: 'set tags create tag label', detail: selection ? undefined : target.tags.join(', '), writes: true, run: () => enter('tags', 'tags') })
  ];
  const off1 = (row: Row): Row => (stale && row.writes ? { ...row, off: '' } : row);
  const itemRows = (selection ? steps : [single[0]!, ...steps, ...single.slice(1)]).map(off1);
  const create = [act('new', 'New item…', { keys: 'n', icon: Plus, other: 'create item add', writes: true }), act('child', 'New child…', { keys: 'c', icon: Plus, other: 'create child add', writes: true })].map(off1);
  const views = VIEWS.map((view, index) => act(`view:${view.name}`, view.name, { detail: String(view.count), keys: String(index + 1), other: 'open view', kind: 'view' }));
  const goTo = [
    act('roadmap', 'Show as roadmap', { keys: 'M', other: 'view roadmap switch' }),
    act('search', 'Search this list', { keys: '/', icon: Search, other: 'filter focus filter search items' }),
    act('items', 'Go to Items', { keys: 'L', icon: ListTodo, other: 'list backlog' }),
    act('trash', 'Go to Trash', { icon: Trash2, other: 'deleted' })
  ];
  const app = [act('theme', 'Theme…', { other: 'dark light colours', run: () => enter('theme', 'theme') }), act('keys', 'Show keys', { keys: '?', other: 'help shortcuts legend' })];

  // In the grouped list the word at the end of a row is left out.
  const plain = (list: readonly Row[]) => list.map((row) => ({ ...row, kind: undefined }));
  const index = new Map<string, Row>();
  const groups: Group[] = [];
  const add = (value: string, list: readonly Row[]) => {
    if (list.length === 0) return;
    for (const row of list) index.set(row.id, row);
    groups.push({ value, items: list.map((row) => row.id) });
  };
  let note = '';
  let quiet = '';

  if (step === 'tags') {
    const all = [...new Set([...target.tags, ...rows.flatMap((row) => row.tags).sort()])];
    const toggle = (tag: string) => {
      const has = target.tags.includes(tag);
      setRows(rows.map((row) => (row.id === TARGET ? { ...row, tags: has ? row.tags.filter((name) => name !== tag) : [...row.tags, tag] } : row)));
      setTagNote(`${has ? 'Removed' : 'Added'} “${tag}”.`);
      setText('');
    };
    const found: Row[] = all.filter((tag) => matches(text, tag)).map((tag) => ({ id: `tag:${tag}`, name: tag, check: target.tags.includes(tag), writes: true, run: () => toggle(tag) }));
    const name = text.trim();
    if (name && !all.includes(name)) found.push({ id: 'tag-new', name: `Add “${name}” as a new tag`, icon: Plus, run: () => toggle(name) });
    add('Tags', found);
    quiet = tagNote;
  } else if (step === 'theme') {
    add('Theme', ['Light', 'Dark', 'System'].filter((name) => matches(text, name)).map((name) => act(`theme:${name}`, name)));
  } else if (step) {
    const found = values(step).filter((value) => matches(text, value));
    add(`${step[0]!.toUpperCase()}${step.slice(1)}`, plain(found.map((value) => off1(valueRow(step, value, value)))));
    if (found.length === 0) note = `No ${step} matches “${text}”.`;
  } else if (!text) {
    const impossible = itemRows.filter((row) => row.off);
    const fold: Row = { id: 'fold', name: `${impossible.length} actions are not possible now`, run: () => setUnfolded(!unfolded) };
    add('Item', plain(off === 'folded' && impossible.length > 0 ? [...itemRows.filter((row) => !row.off), fold, ...(unfolded ? impossible : [])] : itemRows));
    add('Create', plain(create));
    add('Views', plain(views));
    add('Go to', plain(goTo));
    add('App', plain(app));
  } else {
    const byRank = (list: readonly Row[]) => [...list].sort((a, b) => rank(a.name, text) - rank(b.name, text));
    const direct = text.trim().length < 2 ? [] : (['status', 'type', 'priority'] as const).flatMap((field) => values(field).map((value) => off1(valueRow(field, value, `Set ${field}: ${value}`))));
    const actions = byRank([...itemRows, ...create, ...goTo, ...app, ...direct].filter((row) => matches(text, row.name, row.other)));
    const foundViews = byRank(views.filter((row) => matches(text, row.name, row.other)));
    const hits = search === 'ready' ? rows.filter((row) => matches(text, row.title, row.id)) : [];
    const found: Row[] = byRank(hits.map((row) => ({ id: `item:${row.id}`, name: row.title, item: row, kind: 'item', run: () => (close(), setToast({ message: `Draft: “${row.title}” opens in the drawer.` })) })));
    const shown = found.slice(0, 8);
    if (found.length > 8) shown.push(act('all', `Show all ${found.length} in the list`, { kind: undefined }));
    if (search === 'silent') shown.push({ id: 'retry', name: 'Try again', run: () => {} });
    const itemsHead = search === 'searching' ? 'Items · Searching…' : search === 'silent' ? 'Items · The server did not answer.' : 'Items';
    const groupItems = () => {
      if (shown.length > 0) add(itemsHead, plain(shown));
      else if (search === 'searching') groups.push({ value: itemsHead, items: [] });
    };
    if (order === 'mixed') add('Results', byRank([...actions, ...foundViews, ...shown]));
    else {
      if (order === 'items') groupItems();
      add('Actions', plain(actions));
      add('Views', plain(foundViews));
      if (order === 'actions') groupItems();
    }
    if (search === 'ready' && index.size === 0) {
      note = `Nothing matches “${text}”.`;
      add('Create', plain([act('new-text', `New item “${text}”…`, { icon: Plus, writes: true })]));
    }
  }

  // The row that is active when the palette opens or a step starts: the present value, else the first row that can run.
  const present = step === 'status' || step === 'type' || step === 'priority' ? `${step}:${target[step]}` : null;
  const ids = groups.flatMap((group) => group.items);
  const preferred = [present, before.row].find((id) => id && ids.includes(id)) ?? ids.find((id) => index.get(id)!.off === undefined) ?? ids[0] ?? null;

  const onKeys = (event: KeyboardEvent) => {
    const leave = event.key === 'Escape';
    if (!leave && !(event.key === 'Backspace' && step && !text)) return;
    event.preventDefault();
    event.stopPropagation();
    if (step) back();
    else close();
  };

  const applyAgain = () => {
    setRefused(false);
    // The story that opens refused holds no write yet: take the first other status.
    if (pending.current) return pending.current();
    const other = values('status').find((value) => value !== target.status)!;
    valueRow('status', other, other).run();
  };

  // Entry in the header.
  const openerKeys = (event: KeyboardEvent) => {
    if (event.key.length !== 1 || event.key === ' ' || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    show(event.key === ':' ? '' : event.key);
  };
  const wide = (
    <Button appearance="outline" icon={Search} aria-keyshortcuts="Control+K Meta+K" className="w-full justify-start" onClick={() => show()}>
      <span className="min-w-0 flex-1 truncate text-left text-text-muted">Find an item or action</span>
      {!phone && <span className="shrink-0 rounded-sm border border-border px-1 font-mono text-xs text-text-muted">Ctrl K</span>}
    </Button>
  );
  const icon = <Button icon={Search} label="Find an item or action" onClick={() => show()} />;
  const header = (
    <div className="flex items-center gap-2" onKeyDown={openerKeys}>
      {phone ? (
        <>
          <Text variant="heading" tone="brand">
            lif
          </Text>
          {entry === 'box' ? <div className="min-w-0 flex-1">{wide}</div> : <div className="flex-1" />}
        </>
      ) : box === 'plain' ? (
        <>
          <Button appearance="outline" icon={Search} onClick={() => show()}>
            Find
          </Button>
          <div className="flex-1" />
        </>
      ) : box === 'left' ? (
        <>
          <div className="w-80">{wide}</div>
          <div className="flex-1" />
        </>
      ) : (
        <div className="flex flex-1 justify-center">
          <div className="w-128 max-w-full">{wide}</div>
        </div>
      )}
      <ConnectionIndicator />
      {phone && entry === 'icon' && icon}
      {phone && <AppSettingsMenu />}
    </div>
  );
  const bottom =
    phone && entry === 'bottom' ? (
      <div className="flex items-center">
        <div className="min-w-0 flex-1">
          <BottomNavigation />
        </div>
        <Button icon={Search} className="h-14 flex-col gap-0.5 px-6 text-xs text-text-muted" onClick={() => show()}>
          Find
        </Button>
      </div>
    ) : (
      <BottomNavigation />
    );

  const list = (
    <>
      <PageHeader title="Items" />
      {/* A phone takes every row, so its page scrolls. */}
      <ItemList label="Items" entries={(phone ? rows : LIST.map((id) => rows.find((row) => row.id === id)!)).map((row) => ({ row }))} onOpen={() => {}} />
    </>
  );

  const placed = phone
    ? 'inset-0 rounded-none border-0'
    : cn('left-1/2 w-2xl max-w-[calc(100%-2rem)] -translate-x-1/2', place === 'centre' && 'top-1/2 max-h-[60%] -translate-y-1/2', place === 'third' && 'top-[15%] max-h-[60%]', place === 'below' && 'top-12 left-60 max-h-[60%] translate-x-0');

  const panel: ReactNode = open && (
    <>
      <div aria-hidden onClick={close} className={cn('absolute inset-0 z-40', (phone || place !== 'below') && 'bg-scrim')} />
      <div role="dialog" aria-modal="true" aria-label="Find an item or action" data-pointer={phone ? 'coarse' : undefined} onKeyDownCapture={onKeys} className={cn(MENU_SURFACE, 'absolute z-40 flex flex-col gap-1 p-2', placed)}>
        {/* One list per step: a new list makes its selected row active, so the present value of a step is the active one. */}
        <Combobox.Root
          key={`${step ?? 'list'}:${live}`}
          items={groups}
          filter={null}
          open
          inline
          autoHighlight={live || text !== startText}
          value={live ? preferred : null}
          inputValue={text}
          onInputValueChange={(next, details) => (details.reason === 'input-change' || details.reason === 'input-clear') && setText(next)}
        >
          <div className="flex items-center gap-2">
            {step && (
              <Button appearance="outline" size="small" icon={ArrowLeft} aria-label={`Back from ${STEP_TEXT[step].name}`} onClick={back}>
                {STEP_TEXT[step].name}
              </Button>
            )}
            <div className={cn(MENU_FIELD, 'min-w-0 flex-1')}>
              <Icon glyph={Search} dim />
              <Combobox.Input ref={input} aria-label="Find an item or action" placeholder={step ? STEP_TEXT[step].field : 'Find an item or action'} className={MENU_FIELD_INPUT} />
              {!phone && <Text variant="id">Esc</Text>}
            </div>
            {phone && <Button size="small" icon={X} label="Close" onClick={close} />}
          </div>
          {step !== 'theme' && (
            <div className="flex items-center gap-2 border-b border-border px-2 py-1">
              <Text variant="meta">Acts on</Text>
              {selection ? (
                <Text variant="label">{targets.length} selected items</Text>
              ) : (
                <>
                  <StatusLabel status={target.status} />
                  <span className="min-w-0 flex-1">
                    <Text variant="label" truncate>
                      {target.title}
                    </Text>
                  </span>
                  <Text variant="id">{target.id}</Text>
                </>
              )}
            </div>
          )}
          {refused && (
            <Alert
              appearance="banner"
              actions={
                <Button appearance="outline" size="small" onClick={applyAgain}>
                  Apply again
                </Button>
              }
            >
              Nothing was changed. The item changed on disk since the list was read.
            </Alert>
          )}
          {stale && (
            <div className="px-2">
              <Text variant="meta">{STALE}</Text>
            </div>
          )}
          {note && (
            <div className="px-2 py-1">
              <Text variant="description">{note}</Text>
            </div>
          )}
          <Combobox.List aria-label="Results" className="min-h-0 overflow-y-auto">
            {(group: Group) => (
              <Combobox.Group key={group.value} items={group.items}>
                <Combobox.GroupLabel className={MENU_HEADING}>{group.value}</Combobox.GroupLabel>
                <Combobox.Collection>
                  {(id: string) => {
                    const row = index.get(id)!;
                    return (
                      <Combobox.Item key={id} value={id} aria-disabled={row.off === undefined ? undefined : true} onClick={() => row.off === undefined && row.run()} className={MENU_ROW}>
                        <RowContent row={row} text={step ? '' : text} off={off} phone={phone} />
                      </Combobox.Item>
                    );
                  }}
                </Combobox.Collection>
              </Combobox.Group>
            )}
          </Combobox.List>
          {selection && !step && !text && (
            <div className="px-2">
              <Text variant="meta">Other actions work on one item at a time.</Text>
            </div>
          )}
          <div role="status" className="px-2">
            <Text variant="meta">{quiet}</Text>
          </div>
        </Combobox.Root>
      </div>
    </>
  );

  const toasts = (
    <ToastRegion>{toast && <Toast message={toast.message} onUndo={toast.undo} onDismiss={() => setToast(null)} />}</ToastRegion>
  );

  // The transform keeps the fixed parts of the shell (bottom bar, messages) inside the stage.
  return (
    <div data-palette-stage className={cn('relative transform-gpu overflow-hidden', phone ? 'mx-auto h-211 w-97.5' : 'h-200 w-full')}>
      <div inert={open} className={cn('h-full overflow-y-auto', phone && entry === 'box' && '[&_header]:sticky [&_header]:top-0 [&_header]:z-10')}>
        <AppShell variant={phone ? 'phone' : 'desktop'} navigation={<Sidebar onToggle={() => {}} />} topNavigation={header} main={list} bottomNavigation={bottom} />
      </div>
      {panel}
      {toasts}
    </div>
  );
}
