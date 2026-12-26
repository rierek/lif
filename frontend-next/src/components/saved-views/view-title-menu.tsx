import { ChevronDown } from 'lucide-react';
import { useEffect } from 'react';
import { useEntryFocus, useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { awaitMenuParts } from '@/lib/menu-at';
import { preloadWhenIdle } from '@/lib/preload-when-idle';
import type { SavedView } from '@/lib/saved-views';
import { SavedViewActions, SavedViewNameBox } from './title-parts';

// The menu loads when the page is idle or the list changes, at the latest with the first focus, hover or press of the title: with the menu code and
// everything its entries show, so that no entry waits for code and the menu also opens once the server is gone.
const loadParts = () =>
  awaitMenuParts([SavedViewActions.place(), SavedViewNameBox.place()]).then((ends) => {
    // The title stays where the name box cannot take its place: the failure is said instead of the menu.
    const failed = ends.find((end) => end.status === 'rejected');
    if (failed) throw failed.reason;
  });
const loadMenu = () =>
  Promise.all([import('@/components/data-table/data-table-menus'), import('./view-title-menu-items'), loadParts()]).then(([table, items]) => ({
    ...table,
    ...items
  }));

// A failure says nothing: the next press loads again and says it.
const preload = () => void loadMenu().catch(() => {});

/** What the name box in place of the title is for: a new view, or a new name for this one, as it was when the box opened. */
export type Naming = 'new' | { view: SavedView; at: number };

export interface ViewTitleMenuProps {
  /** The name of the open view, else "Items". */
  name: string;
  /** The list differs from the open view: the mark "Changed". */
  changed: boolean;
  /** "Save as new view…" or "Rename…": the name box takes the place of the title. */
  onName: (naming: Naming) => void;
  /** What the line must say under the title (a refused save); `null` takes it away. */
  onProblem: (problem: string | null) => void;
}

/** The title of the items page as a button that opens what can be done with the view. It stands inside the `h1`. */
export function ViewTitleMenu({ name, changed, onName, onProblem }: ViewTitleMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadMenu);
  useEffect(() => preloadWhenIdle(preload), []);
  // With the first change at once: "Discard changes" must work when the server goes.
  useEffect(() => {
    if (changed) preload();
  }, [changed]);
  // The name box and the list take the focus: the closing menu leaves it there.
  const { finalFocus, onFocusEntry } = useEntryFocus(popup.trigger);
  return (
    <>
      <Button {...props} data-opener appearance="title" label={changed ? `${name}, changed` : undefined} title={undefined}>
        {/* The name and the chevron stay together; the mark goes below them when the line has no room for it. */}
        <span className="flex min-w-0 items-center gap-2">
          {/* At most two lines; a name that is cut has its whole self as tooltip. */}
          <span data-view-name className="line-clamp-2 min-w-0" onPointerEnter={(event) => tooltip(event.currentTarget, name)}>
            {name}
          </span>
          <Icon glyph={ChevronDown} size="small" />
        </span>{' '}
        {changed && (
          <Badge appearance="solid" tone="warning">
            Changed
          </Badge>
        )}
      </Button>
      {mod && (
        <mod.MenuPopup {...popup} align="start" finalFocus={finalFocus}>
          <mod.ViewTitleMenuItems onName={onName} onProblem={onProblem} onFocusEntry={onFocusEntry} />
        </mod.MenuPopup>
      )}
    </>
  );
}

/** Sets the tooltip when the pointer arrives: only then is it known whether the name is cut. */
function tooltip(element: HTMLElement, name: string): void {
  element.title = element.scrollHeight > element.clientHeight ? name : '';
}
