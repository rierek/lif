import { useId, useMemo, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { ArrowDown, ArrowUp, Bookmark, ChevronDown, CircleHelp, CirclePlay, EllipsisVertical, Flag, House, ListTodo, Pencil, Trash2, X, type LucideIcon } from 'lucide-react';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar } from '@/components/data-view-toolbar/data-view-toolbar';
import { clearFilters, isFiltered, tagOptions } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { ReadyToggle } from '@/components/find/ready-toggle';
import { ViewSettingsMenu } from '@/components/find/view-settings-menu';
import { ViewSwitcher } from '@/components/find/view-switcher';
import { AppSettingsMenu } from '@/components/shell/app-settings-menu';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { NavigationColumn } from '@/components/shell/navigation-column';
import { NAVIGATION_ROW, navigationName } from '@/components/shell/navigation-row';
import { NavigationToggle } from '@/components/shell/navigation-toggle';
import { PageFooter } from '@/components/shell/page-footer';
import { TopNavigation } from '@/components/shell/top-navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { MENU_ROW, MENU_SURFACE } from '@/components/ui/menu-surface';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Toast } from '@/components/ui/toast';
import { ToastRegion } from '@/components/ui/toast-region';
import { useSnapshot } from '@/lib/use-items';
import { cn } from '@/lib/utils';
import { readPage, searchToView, viewToSearch, withPage, type PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import ItemsList from '@/routes/items-list';
import RoadmapView, { type RoadmapCount } from '@/routes/roadmap-view';
import { matches, SAMPLE_CHANGE, SAMPLE_VIEWS, type View } from '@/testing/saved-views';

// Draft-only parts for the look questions about saved views (beans-m7h6; view sheet "Saved views"). They compose the real shell, toolbar,
// list, roadmap, drawer, menu, text field and toast. A change here is pretended: it lives in the story and is gone on reload.

export type SidebarLook = 'plain' | 'tight' | 'under';
export type IconLook = 'plain' | 'filter' | 'none';
export type CollapsedLook = 'plain' | 'one' | 'short';
export type ChangedLook = 'plain' | 'leads' | 'filters' | 'one';
export type PhoneLook = 'plain' | 'name' | 'both';
type Variant = 'desktop' | 'tablet' | 'phone';

const none = () => {};
const count = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

// --- The views of the sample and what a person does with them -----------------------------------------------------------------------

interface Shown {
  state: DataViewState;
  page: PageSettings;
}
const read = (query: string, narrow: boolean): Shown => ({ state: searchToView({ view: query }, narrow), page: readPage({ view: query }) });
/** The view string of what the list shows, written as the items page writes it. */
const write = ({ state, page }: Shown, narrow: boolean, previous = '') => withPage(viewToSearch(state, narrow, { view: previous }), page).view ?? '';

interface Message {
  text: string;
  undo?: () => void;
}

interface Views {
  views: View[];
  home: string | null;
  current: View | undefined;
  shown: Shown;
  changed: boolean;
  /** A list without a view that differs from the plain list. */
  unsaved: boolean;
  /** `new`: the name box of the title line; an ID: that entry is renamed. */
  naming: string | null;
  message: Message | null;
  /** What a screen reader hears after a move. */
  said: string;
  dismiss: () => void;
  change: (next: Partial<Shown>) => void;
  open: (id: string | null) => void;
  startNaming: (id: string | null) => void;
  save: () => void;
  discard: () => void;
  /** Why the name is refused, or nothing once the view is made. */
  saveAs: (name: string) => string | undefined;
  rename: (id: string, name: string) => string | undefined;
  move: (id: string, to: number) => void;
  toggleHome: (view: View) => void;
  remove: (view: View) => void;
}

function useViews(narrow: boolean, start: string | null, change: boolean): Views {
  const [saved, setSaved] = useState({ views: SAMPLE_VIEWS, home: 'to-review' as string | null });
  const [currentId, setCurrentId] = useState(start);
  const [shown, setShown] = useState<Shown>(() => {
    const at = read(SAMPLE_VIEWS.find((v) => v.id === start)?.query ?? '', narrow);
    return change ? { ...at, state: { ...at.state, facets: { ...at.state.facets, ...SAMPLE_CHANGE } } } : at;
  });
  const [naming, setNaming] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [said, setSaid] = useState('');

  const current = saved.views.find((v) => v.id === currentId);
  const query = write(shown, narrow, current?.query);
  const changed = current !== undefined && query !== write(read(current.query, narrow), narrow, current.query);
  const open = (id: string | null) => {
    setCurrentId(id);
    setNaming(null);
    setShown(read(saved.views.find((v) => v.id === id)?.query ?? '', narrow));
  };
  const say = (text: string, undo?: () => void) => setMessage({ text, undo });
  /** Undo puts the old definitions back and leaves the list as it is. */
  const undoable = (text: string, name: string) => {
    const before = saved;
    say(text, () => {
      setSaved(before);
      say(`Restored “${name}”.`);
    });
  };
  /** Why a name is refused, or nothing. */
  const refusal = (name: string, self?: string) => {
    if (name === '') return 'Enter a name.';
    if (name.length > 100) return 'A name has at most 100 characters.';
    const other = saved.views.find((v) => v.id !== self && v.name.toLowerCase() === name.toLowerCase());
    return other ? `A view named “${other.name}” exists. Choose another name.` : undefined;
  };

  return {
    ...saved,
    current,
    shown,
    changed,
    unsaved: current === undefined && query !== '',
    naming,
    message,
    said,
    dismiss: () => setMessage(null),
    change: (next: Partial<Shown>) => setShown((at) => ({ ...at, ...next })),
    open,
    startNaming: setNaming,
    save() {
      if (!current) return;
      undoable(`Saved “${current.name}”.`, current.name);
      setSaved({ ...saved, views: saved.views.map((v) => (v.id === current.id ? { ...v, query } : v)) });
    },
    discard: () => open(currentId),
    saveAs(name: string) {
      const error = refusal(name);
      if (error) return error;
      const id = `view-${saved.views.length}-${name}`;
      setSaved({ ...saved, views: [...saved.views, { id, name, query }] });
      setCurrentId(id);
      setNaming(null);
      say(`Saved the new view “${name}”.`);
    },
    rename(id: string, name: string) {
      const error = refusal(name, id);
      if (error) return error;
      setSaved({ ...saved, views: saved.views.map((v) => (v.id === id ? { ...v, name } : v)) });
      setNaming(null);
    },
    move(id: string, to: number) {
      const views = saved.views.filter((v) => v.id !== id);
      const moved = saved.views.find((v) => v.id === id)!;
      views.splice(to, 0, moved);
      setSaved({ ...saved, views });
      setSaid(`“${moved.name}” is now ${to + 1} of ${views.length}.`);
    },
    toggleHome(view: View) {
      const home = saved.home === view.id ? null : view.id;
      setSaved({ ...saved, home });
      say(`The web UI now opens with ${home ? `“${view.name}”` : 'Items'}.`);
    },
    remove(view: View) {
      const wasHome = saved.home === view.id;
      undoable(`Deleted “${view.name}”.${wasHome ? ' The web UI now opens with Items.' : ''}`, view.name);
      // The list stays as it is; Undo brings the view back and it is the open one again.
      setSaved({ views: saved.views.filter((v) => v.id !== view.id), home: wasHome ? null : saved.home });
    }
  };
}

// --- The name box -------------------------------------------------------------------------------------------------------------------

/** The box a new view or a new name is typed into: Enter saves, Escape closes, a refused name keeps the text and says why. */
function NameBox({ label, initial = '', buttons, onSave, onCancel }: { label: string; initial?: string; buttons: boolean; onSave: (name: string) => string | undefined; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();
  const id = useId();
  const submit = () => setError(onSave(name.trim()));
  return (
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
    >
      <span className="min-w-40 grow basis-64">
        <TextField
          aria-label={label}
          aria-describedby={error ? id : undefined}
          value={name}
          onValueChange={(next) => {
            setName(next);
            setError(undefined);
          }}
          autoFocus
        />
      </span>
      {buttons && (
        <span className="flex gap-2">
          <Button appearance="outline" onClick={submit}>
            Save
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </span>
      )}
      {error && (
        <span id={id} role="alert" className="basis-full">
          <Text variant="body" tone="danger">
            {error}
          </Text>
        </span>
      )}
    </form>
  );
}

// --- The entries --------------------------------------------------------------------------------------------------------------------

/** The icon of a view in each look: the list icon, or what the view filters (a status with its colour, Ready, Roadmap). */
function useViewIcon(look: IconLook) {
  const workflow = useWorkflow();
  return (view: View): ReactNode => {
    if (look === 'none') return <span aria-hidden className="size-4 shrink-0" />;
    let glyph: LucideIcon = ListTodo;
    if (look === 'filter') {
      const { state, page } = read(view.query, false);
      const statuses = state.facets.status?.include ?? [];
      if (statuses.length === 1) {
        const status = workflow.status(statuses[0]!);
        return <Icon glyph={status.glyph} tone={status.color} />;
      }
      if (state.ready) glyph = CirclePlay;
      else if (page.view === 'roadmap') glyph = Flag;
    }
    return <Icon glyph={glyph} />;
  };
}

/** The number at each view: what search and filters of the saved view find. A view without a filter has none. */
function useViewNumber() {
  const { rows } = useSnapshot();
  return (view: View): number | null => {
    const filter = toItemFilter(searchToView({ view: view.query }));
    return filter ? [...rows.values()].filter((row) => matches(row, filter)).length : null;
  };
}

/** The link to a view: a real link (middle click and the browser menu work); a plain click opens it in the story. */
function linkTo(view: View, open: () => void) {
  return {
    href: `?path=/items&view=${encodeURIComponent(view.query)}`,
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      open();
    }
  };
}

/** A row of the navigation: the wash of the current place covers the link and what stands beside it (the look of NavigationList). */
const ENTRY = 'group flex items-center rounded-md text-text hover:bg-accent has-[[aria-current=page]]:bg-brand-soft';
const ENTRY_LINK = 'flex min-w-0 flex-1 items-center gap-3 rounded-md px-3.5 aria-[current=page]:font-medium';

function ViewMenu({ views, view, index, onDelete }: { views: Views; view: View; index: number; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button icon={EllipsisVertical} label={`Actions for ${view.name}`} />} />
      <DropdownMenuContent align="start">
        <DropdownMenuItem glyph={Pencil} onClick={() => views.startNaming(view.id)}>
          Rename
        </DropdownMenuItem>
        {index > 0 && (
          <DropdownMenuItem glyph={ArrowUp} onClick={() => views.move(view.id, index - 1)}>
            Move up
          </DropdownMenuItem>
        )}
        {index < views.views.length - 1 && (
          <DropdownMenuItem glyph={ArrowDown} onClick={() => views.move(view.id, index + 1)}>
            Move down
          </DropdownMenuItem>
        )}
        <DropdownMenuItem glyph={House} onClick={() => views.toggleHome(view)}>
          {views.home === view.id ? 'Remove as home page' : 'Set as home page'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          glyph={Trash2}
          appearance="danger"
          onClick={() => {
            views.remove(view);
            onDelete();
          }}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface ViewListProps {
  views: Views;
  icons: IconLook;
  tight?: boolean;
  /** Touch: number and dots both stand, and nothing is dragged. */
  touch: boolean;
  /** The phone sheet: a rename has its buttons, and a view that opens or goes closes the sheet. */
  sheet?: boolean;
  onLeave?: () => void;
}

function ViewList({ views, icons, tight = false, touch, sheet = false, onLeave = none }: ViewListProps) {
  const icon = useViewIcon(icons);
  const number = useViewNumber();
  const ids = useId();
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  if (views.views.length === 0) {
    return (
      <p className="px-3.5">
        <Text variant="meta">No views yet. Filter the list and choose “Save view”.</Text>
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1">
      {views.views.map((view, index) => {
        const found = number(view);
        const home = views.home === view.id;
        const dropping = drag !== null && drag.over === index && drag.id !== view.id;
        return (
          <li
            key={view.id}
            className={cn('border-y-2 border-transparent', dropping && 'border-t-brand', drag?.id === view.id && 'text-text-dim')}
            draggable={!touch && views.naming !== view.id}
            onDragStart={() => setDrag({ id: view.id, over: index })}
            onDragOver={(event: DragEvent) => {
              if (!drag) return;
              event.preventDefault();
              if (drag.over !== index) setDrag({ ...drag, over: index });
            }}
            onDrop={(event: DragEvent) => {
              event.preventDefault();
              if (drag && drag.id !== view.id) views.move(drag.id, index);
            }}
            onDragEnd={() => setDrag(null)}
          >
            {views.naming === view.id ? (
              <div className="flex px-2">
                <NameBox label={`New name of ${view.name}`} initial={view.name} buttons={sheet} onSave={(name) => views.rename(view.id, name)} onCancel={() => views.startNaming(null)} />
              </div>
            ) : (
              <div className={ENTRY}>
                <a
                  {...linkTo(view, () => {
                    views.open(view.id);
                    onLeave();
                  })}
                  aria-current={views.current?.id === view.id ? 'page' : undefined}
                  aria-label={found === null ? view.name : `${view.name}, ${count(found)}`}
                  aria-describedby={home ? `${ids}-home` : undefined}
                  className={cn(ENTRY_LINK, tight ? 'min-h-(--row-height)' : 'min-h-11')}
                >
                  {icon(view)}
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="truncate" title={view.name}>
                      {view.name}
                    </span>
                    {home && (
                      <span id={`${ids}-home`} className="flex">
                        <Icon glyph={House} size="small" dim label="Home page" />
                      </span>
                    )}
                  </span>
                  {/* A space in the text: axe compares the visible words with the accessible name. */}{' '}
                  {found !== null && (
                    <span className={cn('tabular-nums', !touch && 'group-focus-within:hidden group-hover:hidden group-has-[[data-popup-open]]:hidden')}>
                      <Text variant="meta" tone={found === 0 ? 'dim' : undefined}>
                        {found}
                      </Text>
                    </span>
                  )}
                </a>
                {/* With a pointer the dots take the place of the number; they stay in the tab order all the time. */}
                <span className={cn('flex shrink-0', !touch && 'sr-only group-focus-within:not-sr-only group-hover:not-sr-only group-has-[[data-popup-open]]:not-sr-only')}>
                  <ViewMenu views={views} view={view} index={index} onDelete={onLeave} />
                </span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- The sidebar --------------------------------------------------------------------------------------------------------------------

/** Items or Trash, drawn as NavigationList draws them; here "Items" leaves the open view. */
function Place({ glyph, label, current, collapsed, onOpen }: { glyph: LucideIcon; label: string; current: boolean; collapsed: boolean; onOpen: () => void }) {
  return (
    <a
      href="?path=/items"
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
      title={collapsed ? label : undefined}
      aria-current={current ? 'page' : undefined}
      className={cn(ENTRY_LINK, 'min-h-11 text-text hover:bg-accent aria-[current=page]:bg-brand-soft')}
    >
      <Icon glyph={glyph} />
      <span className={navigationName(collapsed)}>{label}</span>
    </a>
  );
}

/** The collapsed sidebar, A: one icon that opens the views as a small list with names, numbers and the house. */
function ViewsPopover({ views, icons }: { views: Views; icons: IconLook }) {
  const [open, setOpen] = useState(false);
  const icon = useViewIcon(icons);
  const number = useViewNumber();
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button icon={Bookmark} label="Views" className={cn(NAVIGATION_ROW, views.current && 'bg-brand-soft')} />} />
      <Popover.Portal>
        <Popover.Positioner side="right" align="start" sideOffset={8} className="z-50">
          <Popover.Popup aria-label="Views" className={cn('grid w-72 gap-0.5', MENU_SURFACE)}>
            {views.views.map((view) => {
              const found = number(view);
              return (
                <a
                  key={view.id}
                  {...linkTo(view, () => {
                    views.open(view.id);
                    setOpen(false);
                  })}
                  aria-current={views.current?.id === view.id ? 'page' : undefined}
                  className={cn(MENU_ROW, 'aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium')}
                >
                  {icon(view)}
                  <span className="min-w-0 truncate" title={view.name}>
                    {view.name}
                  </span>
                  {views.home === view.id && <Icon glyph={House} size="small" dim label="Home page" />}
                  <span className="ml-auto pl-2 tabular-nums">
                    <Text variant="meta">{found}</Text>
                  </span>
                </a>
              );
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CollapsedViews({ views, look, icons }: { views: Views; look: CollapsedLook; icons: IconLook }) {
  const icon = useViewIcon(icons);
  const number = useViewNumber();
  if (look === 'one') return <ViewsPopover views={views} icons={icons} />;
  return (
    <ul className="flex flex-col gap-1">
      {views.views.map((view) => {
        const found = number(view);
        return (
          <li key={view.id}>
            <a
              {...linkTo(view, () => views.open(view.id))}
              title={view.name}
              aria-label={found === null ? view.name : `${view.name}, ${count(found)}`}
              aria-current={views.current?.id === view.id ? 'page' : undefined}
              className={cn(ENTRY_LINK, 'min-h-11 hover:bg-accent aria-[current=page]:bg-brand-soft')}
            >
              {look === 'short' ? (
                // Drawn by CSS: the link is named by the whole name, which holds no word "Re".
                <span aria-hidden className="flex w-4 justify-center">
                  <Text variant="label" data-short={view.name.slice(0, 2)} render={<span className="before:content-[attr(data-short)]" />} />
                </span>
              ) : (
                icon(view)
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

interface SidebarProps {
  views: Views;
  look: SidebarLook;
  icons: IconLook;
  collapsedLook: CollapsedLook;
  collapsed: boolean;
  onToggle: () => void;
  touch: boolean;
}

function ViewsSidebar({ views, look, icons, collapsedLook, collapsed, onToggle, touch }: SidebarProps) {
  const under = look === 'under';
  const section = (
    <nav aria-label="Views" className={cn(!collapsed && !under && 'mt-4', under && !collapsed && 'ml-5.5 border-l border-border pl-1', collapsed && 'mt-2 border-t border-border pt-2')}>
      {!collapsed && !under && (
        <Text variant="meta" render={<h2 />}>
          <span className="block px-3.5 pb-1">Views</span>
        </Text>
      )}
      {collapsed ? <CollapsedViews views={views} look={collapsedLook} icons={icons} /> : <ViewList views={views} icons={icons} tight={look === 'tight'} touch={touch} />}
    </nav>
  );
  const items = <Place glyph={ListTodo} label="Items" current={views.current === undefined} collapsed={collapsed} onOpen={() => views.open(null)} />;
  const trash = <Place glyph={Trash2} label="Trash" current={false} collapsed={collapsed} onOpen={none} />;
  return (
    <NavigationColumn
      data-testid="sidebar"
      collapsed={collapsed}
      brand={
        <Text variant="heading" tone="brand">
          lif
        </Text>
      }
      foot={<AppSettingsMenu align="start" collapsed={collapsed} />}
    >
      <NavigationToggle expanded={!collapsed} onToggle={onToggle} />
      <nav aria-label="Main" className="flex flex-col gap-1">
        {items}
        {under && !collapsed && section}
        {trash}
      </nav>
      {(!under || collapsed) && section}
    </NavigationColumn>
  );
}

// --- The title line -----------------------------------------------------------------------------------------------------------------

/** What the person can do with a changed view, in each look. `one` hides the three in a menu behind the word "Changed". */
function ChangeButtons({ views, look }: { views: Views; look: ChangedLook }) {
  const quiet = look === 'leads' ? 'ghost' : 'outline';
  const size = look === 'filters' ? 'small' : 'default';
  return (
    <span className="flex flex-wrap gap-2">
      <Button appearance="outline" size={size} onClick={views.save}>
        Save
      </Button>
      <Button appearance={quiet} size={size} onClick={() => views.startNaming('new')}>
        Save as new view
      </Button>
      <Button appearance={quiet} size={size} onClick={views.discard}>
        Discard
      </Button>
    </span>
  );
}

/** The word "Changed" beside the name of the view, in each look; it is announced once, as it appears. */
function ChangedMark({ views, look }: { views: Views; look: ChangedLook }) {
  return (
    <span role="status" className="flex">
      {views.changed &&
        (look === 'plain' ? (
          <Text variant="meta">Changed</Text>
        ) : look === 'one' ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button appearance="outline">
                  Changed
                  <Icon glyph={ChevronDown} size="small" />
                </Button>
              }
            />
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={views.save}>Save</DropdownMenuItem>
              <DropdownMenuItem onClick={() => views.startNaming('new')}>Save as new view</DropdownMenuItem>
              <DropdownMenuItem onClick={views.discard}>Discard</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Badge appearance="outline">Changed</Badge>
        ))}
    </span>
  );
}

const SaveViewButton = ({ views, size }: { views: Views; size?: 'small' }) => (
  <Button appearance="outline" size={size} onClick={() => views.startNaming('new')}>
    Save view
  </Button>
);

const NewViewBox = ({ views }: { views: Views }) => <NameBox label="Name of the new view" buttons onSave={views.saveAs} onCancel={() => views.startNaming(null)} />;

/** Desk and tablet: the title, "Changed", and at the end of the line what the person can do; it wraps when the line is full. */
function TitleLine({ views, look }: { views: Views; look: ChangedLook }) {
  return (
    <div className="flex min-h-(--control-height) flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="text-heading text-text">{views.current?.name ?? 'Items'}</h1>
      <ChangedMark views={views} look={look} />
      <span className="ml-auto flex max-w-full flex-wrap justify-end gap-2">
        {views.naming === 'new' ? (
          <NewViewBox views={views} />
        ) : look === 'filters' || look === 'one' ? (
          look === 'one' && views.unsaved && <SaveViewButton views={views} />
        ) : views.changed ? (
          <ChangeButtons views={views} look={look} />
        ) : (
          views.unsaved && <SaveViewButton views={views} />
        )}
      </span>
    </div>
  );
}

/** Phone: the way to the views in each look, and below it, when the view differs, a line of its own with the buttons. */
function PhoneTitle({ views, look, onViews }: { views: Views; look: PhoneLook; onViews: () => void }) {
  const name = views.current?.name ?? 'Items';
  const button = (
    <Button appearance="outline" icon={Bookmark} aria-haspopup="dialog" onClick={onViews}>
      Views
    </Button>
  );
  return (
    <Stack gap={2}>
      {look === 'plain' ? (
        <>
          <h1 className="sr-only">{name}</h1>
          <span className="flex">{button}</span>
        </>
      ) : look === 'name' ? (
        <h1 className="text-heading text-text">
          <Button aria-haspopup="dialog" className="-mx-3 max-w-full text-left" onClick={onViews}>
            <span className="text-heading text-text">{name}</span>
            <Icon glyph={ChevronDown} />
          </Button>
        </h1>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-heading text-text">{name}</h1>
          {button}
        </div>
      )}
      {(views.naming === 'new' || views.changed || views.unsaved) && (
        <div className="flex flex-wrap items-center gap-2">
          {views.naming === 'new' ? (
            <NewViewBox views={views} />
          ) : views.changed ? (
            <>
              <ChangedMark views={views} look="plain" />
              <ChangeButtons views={views} look="plain" />
            </>
          ) : (
            <SaveViewButton views={views} />
          )}
        </div>
      )}
    </Stack>
  );
}

// --- The page -----------------------------------------------------------------------------------------------------------------------

/** The items page under the title line: the real toolbar and the real List or Roadmap, on the sample rows. */
function Page({ views, look }: { views: Views; look: ChangedLook }) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const [counted, setCounted] = useState<RoadmapCount | null>(null);
  const { state, page } = views.shown;
  const change = (next: DataViewState) => views.change({ state: next });
  const setSettings = (next: Partial<PageSettings>) => views.change({ page: { ...page, ...next } });
  // Memoised: the Roadmap reports its count in an effect on these rows.
  const found = useMemo(() => {
    const filter = toItemFilter(state);
    return [...all.values()].filter((row) => matches(row, filter));
  }, [all, state]);
  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const roadmap = page.view === 'roadmap';
  const shownCount = (roadmap && counted) || { rows: found, total: all.size };
  const groups = {
    views: <ViewSwitcher value={page.view} onValueChange={(view) => setSettings({ view })} />,
    settings: (
      <ViewSettingsMenu
        options={
          roadmap
            ? [
                { label: 'Hide done', checked: page.hideDone, onChange: (on) => setSettings({ hideDone: on }) },
                { label: 'Fold completed runs', checked: page.fold, onChange: (on) => setSettings({ fold: on }) },
                { label: 'Progress', checked: page.progress, onChange: (on) => setSettings({ progress: on }) }
              ]
            : undefined
        }
      />
    ),
    help: <Button icon={CircleHelp} label="Help" />
  };
  const filtersLine = look === 'filters' && views.naming !== 'new' && (views.changed || views.unsaved);
  return (
    <>
      {look === 'filters' ? (
        // The one look that needs the chip line of the toolbar: the FEK toolbar with the same groups, the buttons beside the chips.
        <DataViewToolbar
          state={{ ...state, hidden: [] }}
          onChange={(next) => change({ ...next, hidden: state.hidden })}
          columns={columns}
          rows={shownCount.rows}
          shown={shownCount.rows.length}
          searched
          total={shownCount.total}
          labels={{ search: 'Search items', result: (shown, total) => (isFiltered(state) ? `${shown} of ${total}` : `${total} items`) }}
          defaultOrder="Status"
          extraChips={filtersLine ? views.changed ? <ChangeButtons views={views} look={look} /> : <SaveViewButton views={views} size="small" /> : undefined}
          clear={clearFilters}
          active={isFiltered(state)}
          groups={[<ReadyToggle on={state.ready} onChange={(ready) => change({ ...state, ready })} />, groups.views, <>{groups.settings}{groups.help}</>]}
        />
      ) : (
        <ItemToolbar
          state={state}
          onChange={change}
          columns={columns}
          rows={shownCount.rows}
          total={shownCount.total}
          scopeLabel={undefined}
          error={undefined}
          defaultOrder={roadmap ? 'Roadmap' : 'Status'}
          {...groups}
        />
      )}
      {views.current && found.length === 0 ? (
        <NothingFound views={views} total={all.size} />
      ) : roadmap ? (
        <RoadmapView state={state} onChange={change} found={found} settings={page} onSettings={setSettings} itemId={null} onOpen={none} onClose={none} onHelp={none} onCount={setCounted} />
      ) : (
        <ItemsList state={state} onChange={change} found={found} itemId={null} held={false} onOpen={none} verbs={{ edit: none, complete: none, scrap: none, remove: none }} />
      )}
    </>
  );
}

/** A view that finds nothing names itself; "Edit filter" opens the Filter menu of the toolbar. */
function NothingFound({ views, total }: { views: Views; total: number }) {
  const name = views.current!.name;
  return (
    <EmptyState
      title="No items found"
      message={views.changed ? `Nothing in ${total} items matches your changes to “${name}”.` : `Nothing in ${total} items matches “${name}”.`}
      actions={
        <>
          {views.changed && (
            <Button appearance="outline" onClick={views.discard}>
              Discard
            </Button>
          )}
          <Button appearance="outline" onClick={() => document.querySelector<HTMLElement>('button[aria-label^="Filter"]')?.click()}>
            Edit filter
          </Button>
        </>
      }
    />
  );
}

/** The phone sheet: "Items", then the views; it rises from the bottom edge, as high as its content. */
function ViewsSheet({ views, icons, open, onOpenChange }: { views: Views; icons: IconLook; open: boolean; onOpenChange: (open: boolean) => void }) {
  const close = () => onOpenChange(false);
  return (
    <Drawer side="bottom" open={open} onOpenChange={onOpenChange}>
      {/* As wide as a phone, also where the window is wider (the docs page). */}
      <DrawerContent className="mx-auto max-w-97.5">
        <div data-pointer="coarse" className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <DrawerTitle>Views</DrawerTitle>
            <DrawerClose render={<Button icon={X} label="Close" />} />
          </div>
          <Place
            glyph={ListTodo}
            label="Items"
            current={views.current === undefined}
            collapsed={false}
            onOpen={() => {
              views.open(null);
              close();
            }}
          />
          <ViewList views={views} icons={icons} touch sheet onLeave={close} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export interface ViewsStageProps {
  /** The frame of the app: desk, tablet (touch) or phone (touch). */
  variant?: Variant;
  sidebar?: SidebarLook;
  icons?: IconLook;
  /** Set: the sidebar starts closed to icons, with the views in this look. */
  collapsed?: CollapsedLook;
  changed?: ChangedLook;
  phone?: PhoneLook;
  /** The view that is open at the start. */
  start?: string | null;
  /** The open view starts with one filter more than it saved. */
  change?: boolean;
}

/**
 * The frame of a canvas, at the width of its device. It holds the fixed bars of the app (the transform makes it their containing block).
 * In the story view it fills the window; on the docs page, which shows many apps one below the other, it has a height of its own, and the
 * table does not size itself to the room left in the window.
 */
const FRAME: Record<Variant, string> = {
  desktop: 'h-dvh in-[.sbdocs]:h-160 [&_aside]:h-dvh in-[.sbdocs]:[&_aside]:h-160',
  tablet: 'h-dvh max-w-205 in-[.sbdocs]:h-192 [&_aside]:h-dvh in-[.sbdocs]:[&_aside]:h-192',
  phone: 'h-dvh max-w-97.5 in-[.sbdocs]:h-192'
};

/** The whole items page with saved views, in the looks named. */
export function ViewsStage({ variant = 'desktop', sidebar = 'plain', icons = 'plain', collapsed: collapsedLook, changed = 'plain', phone = 'plain', start = 'to-review', change = false }: ViewsStageProps) {
  const views = useViews(variant === 'phone', start, change);
  const [collapsed, setCollapsed] = useState(collapsedLook !== undefined);
  const [sheet, setSheet] = useState(false);
  const isPhone = variant === 'phone';
  return (
    <div data-pointer={variant === 'desktop' ? undefined : 'coarse'} className={cn('relative transform-gpu overflow-hidden in-[.sbdocs]:[&_:has(>[role=grid])]:max-h-none!', FRAME[variant])}>
      <div className="h-full overflow-auto *:min-h-full">
        <AppShell
          variant={variant}
          navigation={
            <ViewsSidebar views={views} look={sidebar} icons={icons} collapsedLook={collapsedLook ?? 'plain'} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} touch={variant !== 'desktop'} />
          }
          topNavigation={<TopNavigation standalone={isPhone} />}
          footer={<PageFooter />}
          bottomNavigation={isPhone && <BottomNavigation />}
          main={
            <Stack gap={3}>
              {isPhone ? <PhoneTitle views={views} look={phone} onViews={() => setSheet(true)} /> : <TitleLine views={views} look={changed} />}
              <Page views={views} look={isPhone ? 'plain' : changed} />
              <ToastRegion>
                <span className="sr-only">{views.said}</span>
                {views.message && (
                  <Toast
                    message={views.message.text}
                    onUndo={views.message.undo}
                    onDismiss={views.dismiss}
                  />
                )}
              </ToastRegion>
              {isPhone && <ViewsSheet views={views} icons={icons} open={sheet} onOpenChange={setSheet} />}
            </Stack>
          }
        />
      </div>
    </div>
  );
}
