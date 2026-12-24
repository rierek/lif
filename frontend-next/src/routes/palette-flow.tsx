import { useNavigate, useRouterState } from '@tanstack/react-router';
import { CircleQuestionMark, ListTodo, Map, Palette, Search, Table2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CommandPalette, type CommandPaletteGroup, type CommandPaletteRow } from '@/components/command-palette/command-palette';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { THEME } from '@/components/shell/theme';
import { useThemeChoice, writeThemeChoice } from '@/components/theme-control/theme-store';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ToastRegion } from '@/components/ui/toast-region';
import { useBreakpoint } from '@/lib/breakpoints';
import type { Glyph } from '@/lib/glyphs';
import { interaction, type InteractionId } from '@/lib/interactions';
import { byName, matches, orderHits } from '@/lib/palette';
import { openStep } from '@/lib/use-item-sheet';
import { focusList } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useItemSearch } from '@/lib/use-item-search';
import { readPage, searchToView, viewToSearch, withPage } from '@/lib/view-url';

const SHOWN = 8;
/** How long the typing rests before the result is said. */
const SAY_AFTER_MS = 500;
const THEMES = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System']
] as const;

/** An action row and the names it is found by. */
type Entry = CommandPaletteRow & { other?: string };

/**
 * The focus goes to the cursor row of the list or tree of the page that opened, once it is there; after half a second to what stands
 * in its place: an empty list, the search field, else the page title.
 */
function focusMain(tries = 30) {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>('main :is([role="grid"], [role="treegrid"]) :is(tr, [role="row"])[tabindex="0"]');
    if (row) return row.focus();
    if (tries > 0) return focusMain(tries - 1);
    if (focusList(null)) return;
    const title = document.querySelector<HTMLElement>('main h1');
    if (title) title.tabIndex = -1;
    title?.focus();
  });
}

/** The search field of the list, opening it first where the compact bar holds it behind its button. */
function focusSearch() {
  requestAnimationFrame(() => {
    const name = interaction('app.search').label;
    const field = document.querySelector<HTMLElement>(`input[aria-label="${name}"]`);
    if (field?.checkVisibility()) field.focus();
    else document.querySelector<HTMLElement>(`button[aria-label="${name}"]`)?.click();
  });
}

/** `text`, once it has stood for a moment: a screen reader hears the result, not every key. */
function useAfterPause(text: string): string {
  const [said, setSaid] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSaid(text), text ? SAY_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [text]);
  return said;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

type PaletteFlowProps = {
  /** A new object per opening: whether it is open and the text it starts with. */
  ask: { open: boolean; text: string };
  onClose: () => void;
  onHelp: () => void;
};

/**
 * The command palette of the app: the pages, the other form of the Items page, Theme, Show keys and the items the server search finds,
 * each as the interaction map names it. It loads on the first opening.
 */
export default function PaletteFlow({ ask, onClose, onHelp }: PaletteFlowProps) {
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const onItems = location.pathname.endsWith('/items');
  const search = location.search as Parameters<typeof readPage>[0] & { item?: readonly string[] };
  const { rows } = useSnapshot();
  const connection = useConnectionState();
  const phone = useBreakpoint() === 'phone';
  const theme = useThemeChoice(THEME.storageKey);
  const [text, setText] = useState(ask.text);
  const [themeStep, setThemeStep] = useState(false);
  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    if (ask.open) {
      setText(ask.text);
      setThemeStep(false);
    }
  }

  const query = themeStep || !ask.open ? '' : text.trim();
  const found = useItemSearch(query);
  // A row that ran and moved the focus elsewhere: the palette then does not give it back to where it was.
  const moved = useRef(false);
  // Enter before the answer: the first hit of the present text opens when it arrives.
  const waiting = useRef(false);
  useEffect(() => {
    if (ask.open) {
      moved.current = false;
      waiting.current = false;
    }
  }, [ask]);

  const close = () => {
    waiting.current = false;
    onClose();
  };
  const go = (to: () => Promise<void> | void, focus: () => void = () => {}) => {
    moved.current = true;
    close();
    void Promise.resolve(to()).then(focus);
  };
  const openItem = (id: string) =>
    go(() => navigate(onItems ? { to: '.', ...openStep(search.item ?? [], id) } : { to: '/items', ...openStep([], id) }));

  const action = (id: InteractionId, glyph: Glyph, onRun: () => void, more?: Partial<Entry>): Entry => {
    const entry = interaction(id);
    return { id, name: entry.label, other: entry.other, icon: <Icon glyph={glyph} />, keyHint: entry.keys?.[0], onRun, ...more };
  };
  const view = onItems ? readPage(search).view : undefined;
  const switchView = (next: 'list' | 'roadmap') => () =>
    go(() => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), view: next }), state: () => ({}) }), focusMain);
  const goTo: Entry[] = [
    ...(view === 'list' ? [action('go.as-roadmap', Map, switchView('roadmap'))] : []),
    ...(view === 'roadmap' ? [action('go.as-list', Table2, switchView('list'))] : []),
    ...(onItems ? [action('app.search', Search, () => go(() => {}, focusSearch))] : []),
    action('go.items', ListTodo, () => go(() => navigate({ to: '/items' }), focusMain)),
    ...(onItems ? [] : [action('go.roadmap', Map, () => go(() => navigate({ to: '/items', search: { view: 'roadmap' } }), focusMain))]),
    action('go.trash', Trash2, () => go(() => navigate({ to: '/trash' }), focusMain))
  ];
  const appRows: Entry[] = [
    action('app.theme', Palette, () => setThemeStep(true), { name: `${interaction('app.theme').label}…` }),
    // The dialog opens after the palette gave the focus back, so that it returns there too.
    action('app.help', CircleQuestionMark, () => (close(), setTimeout(onHelp, 50)))
  ];
  const themeRow = ([choice, label]: (typeof THEMES)[number], name: string): Entry => ({
    id: `theme:${choice}`,
    name,
    other: interaction('app.theme').other,
    icon: <Icon glyph={Palette} />,
    current: theme === choice,
    detail: theme === choice ? 'now' : undefined,
    onRun: () => (writeThemeChoice(choice, THEME.storageKey), close())
  });

  let groups: CommandPaletteGroup[];
  let empty: string | undefined;
  // What the screen reader is told about a text; "Nothing matches" is announced by the palette itself.
  let result = '';
  if (themeStep) {
    const values = THEMES.filter(([, label]) => matches(text, label)).map((value) => themeRow(value, value[1]));
    groups = values.length ? [{ id: 'theme', heading: interaction('app.theme').label, rows: values }] : [];
    if (!values.length) empty = `No theme matches “${text}”.`;
  } else if (!query) {
    groups = [
      { id: 'go', heading: 'Go to', rows: goTo },
      { id: 'app', heading: 'App', rows: appRows }
    ];
  } else {
    // Values are found directly from two letters on.
    const values = query.length < 2 ? [] : THEMES.map((value) => themeRow(value, `${interaction('app.theme').label}: ${value[1]}`));
    const actions = byName(
      [...goTo, ...appRows, ...values].filter((row) => matches(query, row.name, row.other)),
      query
    );
    const fresh = found.text === query;
    const hits = orderHits(
      found.ids.flatMap((id) => rows.get(id) ?? []),
      found.text
    );
    const items: CommandPaletteRow[] = hits.slice(0, SHOWN).map((hit) => ({
      id: `item:${hit.id}`,
      name: hit.title,
      icon: <TypeGlyph type={hit.type} />,
      meta: (
        <>
          {!phone && <Text variant="meta">{hit.id}</Text>}
          <StatusLabel status={hit.status} />
        </>
      ),
      // Hits of the text before stay in sight until the answer is there, and cannot be opened.
      off: !fresh,
      onRun: () => openItem(hit.id)
    }));
    if (hits.length > SHOWN) {
      items.push({ id: 'all', name: `Show all ${hits.length} in the list`, off: !fresh, onRun: () => go(() => navigate({ to: '/items', search: viewToSearch({ ...searchToView({}, phone), search: found.text }, phone, {}) }), focusMain) });
    }
    let heading = 'Items';
    if (!fresh) heading = 'Items · Searching…';
    else if (found.error !== undefined) heading = `Items · ${found.error}`;
    if (fresh && found.retry) items.push({ id: 'retry', name: 'Try again', onRun: found.retry });
    groups = [
      ...(actions.length ? [{ id: 'actions', heading: 'Actions', rows: actions }] : []),
      ...(items.length || !fresh || found.error !== undefined ? [{ id: 'items', heading, rows: items }] : [])
    ];
    if (!groups.length) empty = `Nothing matches “${query}”.`;
    if (!fresh) result = 'Searching';
    else if (!empty) result = `${count(actions.length, 'action')}, ${count(hits.length, 'item')}`;
  }
  const said = useAfterPause(ask.open ? result : '');

  useEffect(() => {
    if (!waiting.current || found.text !== query) return;
    waiting.current = false;
    const first = orderHits(
      found.ids.flatMap((id) => rows.get(id) ?? []),
      found.text
    )[0];
    if (first) openItem(first.id);
  }, [found]); // eslint-disable-line react-hooks/exhaustive-deps -- on each answer

  return (
    <>
    {/* Mounted with the palette and empty at first, so that what arrives in it is announced. */}
    <ToastRegion announce={said} />
    <CommandPalette
      open={ask.open}
      onOpenChange={(open) => !open && close()}
      text={text}
      onTextChange={(next) => {
        waiting.current = false;
        setText(next);
      }}
      groups={groups}
      step={themeStep ? { id: 'theme', label: interaction('app.theme').label, placeholder: 'Choose a theme', activeRowId: `theme:${theme}` } : undefined}
      onStepBack={() => setThemeStep(false)}
      empty={empty}
      onEnterWithoutRow={() => (waiting.current = query !== '')}
      onRowMove={() => (waiting.current = false)}
      finalFocus={() => !moved.current}
      labels={{ name: interaction('app.palette').label, placeholder: interaction('app.palette').label }}
    />
    </>
  );
}
