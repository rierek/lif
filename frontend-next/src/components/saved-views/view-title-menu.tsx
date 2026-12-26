import { ChevronDown } from 'lucide-react';
import { useEffect } from 'react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import type { SavedView } from '@/lib/saved-views';

// The menu loads on the first focus, hover or press of the title, with the menu code and everything it does.
const loadMenu = () => Promise.all([import('@/components/data-table/data-table-menus'), import('./view-title-menu-items')]).then(([table, items]) => ({ ...table, ...items }));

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
  // With the first change, so that "Discard changes" is still there when the server is gone before the menu was ever opened.
  useEffect(() => {
    if (changed) loadMenu().catch(() => {});
  }, [changed]);
  return (
    <>
      <Button {...props} data-opener appearance="title" label={changed ? `${name}, changed` : undefined} title={undefined}>
        {/* At most two lines; the mark and the chevron never shrink. */}
        <span title={name} className="line-clamp-2 min-w-0">
          {name}
        </span>{' '}
        {changed && (
          <Badge appearance="solid" tone="warning">
            Changed
          </Badge>
        )}
        <Icon glyph={ChevronDown} size="small" />
      </Button>
      {mod && (
        <mod.MenuPopup {...popup} align="start">
          <mod.ViewTitleMenuItems onName={onName} onProblem={onProblem} />
        </mod.MenuPopup>
      )}
    </>
  );
}
