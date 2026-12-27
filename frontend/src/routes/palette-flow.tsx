import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { Archive, CircleQuestionMark, Compass, ListTodo, Map, Palette, Plus, Search, SquareKanban, Table2, Trash2, TriangleAlert, Undo2, Waves } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOpenView, useViewCounts, useViewLook } from '@/components/saved-views';
import { CommandPalette, type CommandPaletteGroup, type CommandPaletteRow } from '@/components/command-palette/command-palette';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { THEME } from '@/components/shell/theme';
import { useThemeChoice, writeThemeChoice } from '@/components/theme-control/theme-store';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Toast } from '@/components/ui/toast';
import { useBreakpoint } from '@/lib/breakpoints';
import { useSelection } from '@/lib/bulk-selection';
import { WRITES_OFF } from '@/lib/connection';
import { focusReturn } from '@/lib/focus-back';
import { focusSearch } from '@/lib/focus-search';
import { heldBack } from '@/lib/held-back';
import { undoButton } from '@/lib/undo-button';
import { lazyPart } from '@/lib/lazy-part';
import type { Glyph } from '@/lib/glyphs';
import { targetAt } from '@/lib/action-target';
import { toView } from '@/lib/item-keys';
import { ARCHIVED_REASON, interaction, keyStep, stepOff, type ActionTarget, type InteractionId } from '@/lib/interactions';
import type { NewItemStart } from '@/lib/new-item';
import { byName, hitRank, matches, orderHits, parseAdd } from '@/lib/palette';
import { PLACE_NAMES, SEARCH_PLACES, inPlaces, placeWords, placesOf, searchChoice, searchFilter, type SearchPlace } from '@/lib/search-places';
import { useArchivedTarget } from '@/lib/use-archived-target';
import { fetchEveryItemId } from '@/lib/item-ids';
import { childAllowed, startNewItem } from '@/lib/start-new-item';
import { openSearch, sameList } from '@/lib/saved-views';
import { openStep } from '@/lib/use-item-sheet';
import { focusMain } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { dialogOpen } from '@/lib/use-shortcuts';
import { searchKey, useItemSearch } from '@/lib/use-item-search';
import { readPage, searchToView, viewToSearch, withPage, type ItemsView } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import type { ItemAsk } from './item-action-flow';
import type { FindingStep, PaletteStep } from '@/lib/app-overlays';
import { noItem, usePaletteItem, type Entry, type ItemStep, type Said } from './palette-item';
import { usePaletteSelection } from './palette-selection';

// The dialogs of the item menus, the same as a row's.
const ItemActionFlow = lazyPart(() => import('./item-action-flow').then((m) => m.default));

const SHOWN = 8;
/** The view string of the Roadmap with nothing else set. */
const ROADMAP = 'view=roadmap';
/** How long the typing rests before the result is said. */
const SAY_AFTER_MS = 500;
const THEMES = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System']
] as const;

/** Watches for half a second whether the focused row leaves the view, and then puts the focus on the list. */
function recoverFocus(frames = 30) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) return focusMain();
    if (frames > 0) recoverFocus(frames - 1);
  });
}

/** The focus goes into the open item's drawer, once the palette has let go of it. */
function focusDrawer() {
  afterPalette(() => [...document.querySelectorAll<HTMLElement>('[data-swipe-direction]')].at(-1)?.focus());
}

/** Runs `then` once the palette has let go of the focus. */
function afterPalette(then: () => void, tries = 60) {
  requestAnimationFrame(() => (dialogOpen(true) && tries > 0 ? afterPalette(then, tries - 1) : then()));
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
const keyOf = (id: InteractionId) => interaction(id).keys?.[0];

type PaletteFlowProps = {
  /** Whether it is open, the text it starts with and what had the focus before. */
  ask: {
    open: boolean;
    text: string;
    from: Element | null;
    /**
     * Open at a step: Escape and the arrow back then close. With `id` a menu entry, the Board or a finding asked for that item; without
     * it a key asked, for what the focus is on. Where the step cannot act the palette opens at its first page, which says why.
     */
    at?: { id?: string; step: PaletteStep; finding?: FindingStep };
  };
  onClose: () => void;
  onHelp: () => void;
};

/**
 * The command palette of the app: the actions on the item in front of the person, a new item or child (also by name with "add:"), the
 * pages, the other form of the Items page, Theme, Keys and legend and the items the server search finds, each as the interaction map names it.
 * It loads on the first opening.
 */
export default function PaletteFlow({ ask, onClose, onHelp }: PaletteFlowProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const workflow = useWorkflow();
  const location = useRouterState({ select: (state) => state.location });
  const onItems = location.pathname.endsWith('/items');
  // The pages with a list to search; Start and Problems have the drawer and the edit form without one.
  const onList = onItems || location.pathname.endsWith('/archive');
  const onPage = onList || location.pathname.endsWith('/start') || location.pathname.endsWith('/problems');
  const search = location.search as Parameters<typeof readPage>[0] & { item?: readonly string[] };
  const { rows } = useSnapshot();
  const connection = useConnectionState();
  const phone = useBreakpoint() === 'phone';
  const theme = useThemeChoice(THEME.storageKey);
  const [text, setText] = useState(ask.text);
  const aim = (): { target: ActionTarget; step: ItemStep | null } => {
    const target: ActionTarget = ask.at?.id ? { kind: 'item', id: ask.at.id } : targetAt(ask.from, search.item, rows);
    const step = ask.at?.step;
    // A finding knows that its step can act, and may ask for an item that is not listed yet.
    if (!step || ask.at!.finding) return { target, step: step ?? null };
    const off = (id: string) => stepOff(step, rows.get(id), heldBack(id), workflow.types);
    return { target, step: keyStep(step, target, connection === 'live', off) };
  };
  const [aimed, setAimed] = useState(aim);
  const target = aimed.target;
  const [step, setStep] = useState<'theme' | 'places' | ItemStep | null>(aimed.step);
  // Where the finder searches. The choice ends with the finder, so no forgotten limit hides hits.
  const [places, setPlaces] = useState<SearchPlace[]>([]);
  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    // Each opening starts fresh; the target does not change while it is open.
    if (ask.open && !seen.open) {
      const next = aim();
      setText(ask.text);
      setStep(next.step);
      setPlaces([]);
      setAimed(next);
    } else if (ask.open) setText(ask.text);
  }
  /** It opened at its step: Escape closes, and the focus goes back to what asked. */
  const direct = ask.at !== undefined && aimed.step !== null;
  const themeStep = step === 'theme';
  const placesStep = step === 'places';
  /** A step of the palette itself, not of an item. */
  const ownStep = themeStep || placesStep;

  // "add:" shows its one create row alone: the server is not asked.
  const add = step ? null : parseAdd(text);
  const query = step || !ask.open || add ? '' : text.trim();
  // The archived items are in the answer too: the rows below leave them out, but the one whose ID is the text is shown.
  const asking = query ? searchFilter(query, places) : undefined;
  const found = useItemSearch(asking, fetchEveryItemId);
  /** The hit whose ID is the text (any letter case) and that no list holds: an archived item, or one still on its way. */
  const unlisted = (ids: readonly string[], text: string) => ids.find((id) => !rows.has(id) && hitRank({ id, title: '' }, text) === 0);
  const exact = useArchivedTarget((found.text === query && unlisted(found.ids, query)) || '');
  const [message, setMessage] = useState<(Said & { count: number }) | null>(null);
  const tell = useCallback((next: Said) => setMessage((last) => ({ ...next, count: (last?.count ?? 0) + 1 })), []);
  const [asked, setAsked] = useState<ItemAsk | null>(null);
  // Taken at the opening, while the menu button of a step still stands in its sheet.
  const opener = ask.from as HTMLElement | null;
  const focus = useMemo(() => focusReturn(opener), [opener]);
  // A row that ran and moved the focus elsewhere: the palette then does not give it back to where it was.
  const moved = useRef(false);
  // Enter before the answer: the first hit of the present text opens when it arrives.
  const waiting = useRef(false);
  useEffect(() => {
    if (ask.open) {
      moved.current = false;
      waiting.current = false;
      item.reset();
    }
  }, [ask.open]); // eslint-disable-line react-hooks/exhaustive-deps -- once per opening

  const close = () => {
    waiting.current = false;
    onClose();
  };
  const go = (to: () => Promise<void> | void, focus: () => void = () => {}) => {
    moved.current = true;
    close();
    void Promise.resolve(to()).then(focus);
  };
  /** The item of the step the palette opened at. */
  const directId = direct && target.kind === 'item' ? target.id : undefined;
  const single = usePaletteItem({
    target,
    open: ask.open,
    text,
    setText,
    step: step === 'theme' || step === 'places' || target.kind === 'selection' ? null : step,
    setStep,
    // On a phone an item's drawer covers the list and stays open: the focus goes there.
    focusMain: phone && onPage && search.item?.length ? focusDrawer : focusMain,
    close,
    leave: go,
    ask: (asked) => setAsked({ ...asked, announce: !!ask.at?.finding, opener: ask.from as HTMLElement | null }),
    // Asked from a menu: its button gets the focus back, or the drawer's title once the row has left.
    finding: ask.at?.finding,
    onMoved: directId !== undefined && !ask.at!.finding ? (id) => afterPalette(() => focus.back(id, !!search.item?.length)) : undefined,
    say: tell,
    onItems,
    onPage,
    search,
    phone
  });
  const selection = useSelection();
  const many = usePaletteSelection({
    selection: target.kind === 'selection' ? selection : null,
    text,
    step: target.kind === 'selection' && step !== 'theme' && step !== 'places' ? step : null,
    setStep,
    close,
    keepFocus: () => recoverFocus(),
    phone
  });
  const item = target.kind === 'selection' ? many : single;
  const openItem = (id: string) =>
    // Its drawer is open already: nothing to navigate, the focus goes into it.
    onPage && search.item?.at(-1) === id
      ? go(() => {}, focusDrawer)
      : go(() => navigate(onPage ? { to: '.', ...openStep(search.item ?? [], id) } : { to: '/items', ...openStep([], id) }));

  const action = (id: InteractionId, glyph: Glyph, onRun: () => void, more?: Partial<Entry>): Entry => {
    const entry = interaction(id);
    return { id, name: entry.label, other: entry.other, icon: <Icon glyph={glyph} />, keyHint: entry.keys?.[0], onRun, ...more };
  };
  const view = onItems ? readPage(search).view : undefined;
  // Waves shows the children of the scope: without one there is nothing to show it of.
  const scoped = onItems && searchToView(search).scope !== null;
  const switchView = (next: ItemsView) => () => go(() => toView(router, next), focusMain);
  // The saved views, in the order of the sidebar; none while they load or cannot be read (the sidebar says why).
  const saved = useOpenView();
  // A view of that name that shows the plain Roadmap stands for the row under "Go to".
  const roadmapListed = saved.views?.some((entry) => entry.name === interaction('go.roadmap').label && sameList(entry.query, ROADMAP));
  const goTo: Entry[] = [
    ...(view && view !== 'roadmap' ? [action('go.as-roadmap', Map, switchView('roadmap'), { keyHint: keyOf('app.roadmap') })] : []),
    ...(view && view !== 'list' ? [action('go.as-list', Table2, switchView('list'), { keyHint: keyOf('app.list') })] : []),
    ...(view && view !== 'board' ? [action('go.as-board', SquareKanban, switchView('board'))] : []),
    ...(view !== 'waves' && scoped ? [action('go.as-waves', Waves, switchView('waves'))] : []),
    ...(onList ? [action('app.search', Search, () => go(() => {}, () => requestAnimationFrame(() => focusSearch())))] : []),
    action('go.start', Compass, () => go(() => navigate({ to: '/start' }), focusMain)),
    action('go.items', ListTodo, () => go(() => navigate({ to: '/items' }), focusMain)),
    ...(onItems || roadmapListed ? [] : [action('go.roadmap', Map, () => go(() => navigate({ to: '/items', search: { view: ROADMAP } }), focusMain))]),
    action('go.archive', Archive, () => go(() => navigate({ to: '/archive' }), focusMain)),
    action('go.problems', TriangleAlert, () => go(() => navigate({ to: '/problems' }), focusMain)),
    action('go.trash', Trash2, () => go(() => navigate({ to: '/trash' }), focusMain))
  ];
  const appRows: Entry[] = [
    action('app.theme', Palette, () => setStep('theme')),
    // The dialog opens after the palette gave the focus back, so that it returns there too.
    action('app.help', CircleQuestionMark, () => (close(), setTimeout(onHelp, 50))),
    // While there is something to take back; the press runs once the palette has given the focus back.
    ...(ask.open && undoButton() ? [action('app.undo', Undo2, () => (close(), afterPalette(() => undoButton()?.click())))] : [])
  ];
  // A new item: from every page, with what was typed here. "New child" is of the one item in front of the person.
  const writesOff = connection === 'live' ? undefined : WRITES_OFF[connection];
  const start = (parent?: string, what?: NewItemStart) => go(() => startNewItem(router, parent, what));
  const newRow = (name: string, off: string | undefined, what?: NewItemStart): Entry => ({
    ...action('item.new', Plus, () => start(undefined, what), off ? { off, hold: true } : undefined),
    name,
    // `n` opens an empty form: a row that carries a title or a type has no key.
    ...(what && { keyHint: undefined })
  });
  const newItemRow = newRow(interaction('item.new').label, writesOff);
  const inFront = target.kind === 'item' ? rows.get(target.id) : undefined;
  const childVerdict = inFront ? (writesOff ?? childAllowed(inFront, workflow)) : item.archived ? ARCHIVED_REASON : noItem(true);
  const childRow = action(
    'item.create',
    Plus,
    () => start(inFront!.id),
    childVerdict === true
      ? // `c` acts on the open item only: no hint when the palette aims at a row.
        { keyHint: onPage && search.item?.at(-1) === inFront!.id ? interaction('item.create').keys![0] : undefined }
      : { off: childVerdict, keyHint: undefined, hold: true }
  );
  const createRows = inFront ? [newItemRow, childRow] : [newItemRow];
  // Found by name also without an item, off with the reason, like the other item actions.
  const findableCreate = target.kind === 'selection' ? [newItemRow] : [newItemRow, childRow];
  /** The one row of "add:": the item to create by name, or what is missing for it. */
  const addRow = ({ type, title }: NonNullable<ReturnType<typeof parseAdd>>): Entry => {
    const known = type === null ? undefined : workflow.types.find((entry) => entry.name.toLowerCase() === type.toLowerCase())?.name;
    const wrong = type !== null && known === undefined ? `There is no type “${type}”. Types: ${workflow.types.map((entry) => entry.name).join(', ')}.` : undefined;
    const off = wrong ?? (title === '' ? 'Type a title after “add:”.' : writesOff);
    const name = off ? interaction('item.new').label : `New ${known ?? 'item'} “${title}”`;
    return newRow(name, off, { title, type: known });
  };
  const counts = useViewCounts(saved.views);
  const look = useViewLook();
  const viewRows: Entry[] = (saved.views ?? []).map((entry, at) => {
    const { glyph, tone } = look(entry);
    return {
      id: `view:${entry.id}`,
      name: entry.name,
      other: 'view saved open',
      icon: <Icon glyph={glyph} tone={tone} />,
      meta: counts[at] == null ? undefined : <Text variant="meta">{counts[at]}</Text>,
      // The digit that opens it from any page; views from the tenth on have none.
      keyHint: at < 9 ? String(at + 1) : undefined,
      current: entry.id === saved.view?.id,
      onRun: () => go(() => navigate({ to: '/items', search: { view: openSearch(entry) } }), focusMain)
    };
  });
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
  } else if (placesStep) {
    const checked = placesOf(places);
    const values: Entry[] = SEARCH_PLACES.filter((place) => matches(text, PLACE_NAMES[place])).map((place) => {
      const on = checked.includes(place);
      return {
        id: `place:${place}`,
        name: PLACE_NAMES[place],
        icon: <Icon glyph={Search} />,
        current: on,
        off: on && checked.length === 1 ? 'One place stays on.' : undefined,
        onRun: () => setPlaces(searchChoice(on ? checked.filter((each) => each !== place) : [...checked, place]))
      };
    });
    groups = values.length ? [{ id: 'places', heading: 'Search in', rows: values }] : [];
    if (!values.length) empty = `No place matches “${text}”.`;
  } else if (item.view) {
    groups = item.view.rows.length ? [{ id: item.view.step.id, heading: item.view.heading, rows: item.view.rows }] : [];
    empty = item.view.empty;
  } else if (add) {
    groups = [{ id: 'create', heading: 'Create', rows: [addRow(add)] }];
  } else if (!query) {
    groups = [
      { id: 'item', heading: 'Item', rows: item.rows },
      { id: 'create', heading: 'Create', rows: createRows },
      ...(viewRows.length ? [{ id: 'views', heading: 'Views', rows: viewRows }] : []),
      { id: 'go', heading: 'Go to', rows: goTo },
      { id: 'app', heading: 'App', rows: appRows }
    ];
  } else {
    // Values are found directly from two letters on.
    const values = query.length < 2 ? [] : THEMES.map((value) => themeRow(value, `${interaction('app.theme').label}: ${value[1]}`));
    const actions = byName(
      [...item.findable(query), ...findableCreate, ...goTo, ...appRows, ...values].filter((row) => matches(query, row.name, row.other)),
      query
    );
    const foundViews = byName(
      viewRows.filter((row) => matches(query, row.name, row.other)),
      query
    );
    const fresh = found.key === searchKey(asking);
    /** " in title" behind a sentence about the search, while it looks elsewhere than usual. */
    const where = places.length > 0 ? ` ${inPlaces(places)}` : '';
    const hits = orderHits(
      found.ids.flatMap((id) => rows.get(id) ?? []),
      found.text
    );
    // Hits of the text before stay in sight until the answer is there, and cannot be opened; so do those of a text that is the ID
    // of an archived item until the server has named it, which then stands first. "Search in" waits with them.
    const unready = !fresh || exact.line === 'Loading';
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
      waiting: unready,
      onRun: () => openItem(hit.id)
    }));
    if (hits.length > SHOWN) {
      items.push({ id: 'all', name: `Show all ${hits.length} in the list`, waiting: unready, onRun: () => go(() => navigate({ to: '/items', search: viewToSearch({ ...searchToView({}, phone), search: found.text, searchIn: places }, phone, {}) }), focusMain) });
    }
    const heading = ['Items', places.length > 0 && inPlaces(places), !fresh && 'Searching…'].filter(Boolean).join(' · ');
    const note = fresh ? found.error : undefined;
    if (fresh && found.retry) items.push({ id: 'retry', name: 'Try again', onRun: found.retry });
    // Something found, or still looked for; "Search in" below it is there either way, so a limit can always be taken back.
    const searched = items.length > 0 || !fresh || found.error !== undefined;
    const itemGroup = {
      id: 'items',
      heading,
      note,
      // While the answer is out it waits with the hits, so an Enter typed ahead opens the first hit and not this step.
      rows: [...items, { id: 'search.places', name: `Search in: ${placeWords(places)}…`, icon: <Icon glyph={Search} />, waiting: unready, onRun: () => setStep('places') }]
    };
    groups = [
      ...(actions.length ? [{ id: 'actions', heading: 'Actions', rows: actions }] : []),
      ...(foundViews.length ? [{ id: 'views', heading: 'Views', rows: foundViews }] : []),
      ...(searched ? [itemGroup] : [])
    ];
    // The archive is not searched here: the way to search it stands for every text.
    const search = viewToSearch({ ...searchToView({}, phone), search: query, searchIn: places }, phone, {});
    const archive = {
      id: 'archive',
      heading: 'Archive',
      rows: [{ id: 'search.archive', name: `Search the archive for “${query}”`, icon: <Icon glyph={Archive} />, onRun: () => go(() => navigate({ to: '/archive', search }), focusMain) }]
    };
    const named = fresh ? exact.item : undefined;
    const withPlaces = searched ? groups : [...groups, itemGroup];
    if (named) {
      const row: CommandPaletteRow = {
        id: `item:${named.id}`,
        name: named.title,
        icon: <Icon glyph={Archive} />,
        meta: (
          <>
            {!phone && <Text variant="meta">{named.id}</Text>}
            <StatusLabel status={named.status} />
          </>
        ),
        onRun: () => openItem(named.id)
      };
      groups = [{ id: 'archived', heading: 'Archived item', rows: [row] }, ...withPlaces, archive];
    } else if (!groups.length) {
      // Nothing live. With an archived hit in the answer, Enter searches the archive before it starts a second item of that title;
      // else the text is new, and "New item" stands first.
      const held = found.ids.some((id) => !rows.has(id));
      const create = { id: 'create', heading: 'Create', rows: [newRow(`New item “${query}”`, writesOff, { title: query })] };
      empty = held ? `No item outside the archive matches “${query}”${where}.` : `Nothing matches “${query}”${where}.`;
      groups = [...(held ? [archive, create] : [create, archive]), itemGroup];
    } else groups = fresh ? [...withPlaces, archive] : withPlaces;
    if (!fresh) result = 'Searching';
    else if (note !== undefined) result = note;
    else if (!empty) result = count(actions.length + foundViews.length + hits.length + (named ? 1 : 0), 'result');
  }
  const said = useAfterPause(ask.open ? result : '');

  useEffect(() => {
    if (!waiting.current || !query || found.key !== searchKey(asking)) return;
    waiting.current = false;
    const first =
      unlisted(found.ids, found.text) ??
      orderHits(
        found.ids.flatMap((id) => rows.get(id) ?? []),
        found.text
      )[0]?.id;
    if (first) openItem(first);
  }, [found]); // eslint-disable-line react-hooks/exhaustive-deps -- on each answer

  return (
    <>
    {asked && (
      <Suspense fallback={null}>
        <ItemActionFlow ask={asked} path={search.item ?? []} onKeep={(keep) => void navigate({ to: '.', search: (prev) => ({ ...prev, item: keep > 0 ? search.item!.slice(0, keep) : undefined }) })} />
      </Suspense>
    )}
    {/* The message of the palette, in this one place; it stands in the region of the app and keeps its own time. */}
    {message && (
      <Toast
        key={message.count}
        message={message.message}
        onUndo={
          message.undo &&
          (() => {
            const undo = message.undo!;
            setMessage(null);
            undo();
          })
        }
        onDismiss={() => setMessage(null)}
      />
    )}
    <CommandPalette
      open={ask.open}
      onOpenChange={(open) => !open && close()}
      text={text}
      onTextChange={(next) => {
        waiting.current = false;
        setText(next);
      }}
      groups={groups}
      step={
        themeStep
          ? { id: 'theme', label: interaction('app.theme').label, placeholder: 'Choose a theme', activeRowId: `theme:${theme}` }
          : placesStep
            ? { id: 'places', label: 'Search in', placeholder: 'Choose where to search' }
            : item.view?.step
      }
      onStepBack={() => {
        if (direct) return close();
        item.reset();
        setStep(null);
      }}
      context={ownStep ? undefined : item.context}
      notice={item.notice}
      foot={item.view ? item.view.foot : !query && !ownStep ? item.foot : undefined}
      // Inside the dialog: a screen reader does not hear what stands behind it.
      announce={said}
      empty={empty}
      // Only while the answer is still out: later answers (a new connection) open nothing.
      onEnterWithoutRow={() => (waiting.current = query !== '' && found.key !== searchKey(asking))}
      onRowMove={() => (waiting.current = false)}
      // A card that left for its new place before the palette closed gets the focus from `onMoved`, not the one focused before it.
      finalFocus={direct ? () => (moved.current ? false : opener?.isConnected ? opener : (focus.title() ?? !focus.onBoard)) : () => !moved.current}
      labels={{ name: interaction('app.palette').label, placeholder: interaction('app.palette').label }}
    />
    </>
  );
}
