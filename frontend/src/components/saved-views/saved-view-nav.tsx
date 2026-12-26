import { Bookmark } from 'lucide-react';
import { Suspense, useRef, useState, type ReactNode } from 'react';
import { NAVIGATION_ROW } from '@/components/shell/navigation-row';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import { cn } from '@/lib/utils';

const SavedViewFlyout = lazyPart(() => import('./saved-view-flyout').then((m) => m.SavedViewFlyout));

export interface SavedViewNavProps {
  /** The sidebar is closed to icons: one "Views" button that opens the list beside it. */
  collapsed: boolean;
  /** A view is open: the button of the closed sidebar takes the wash of the current place. */
  current: boolean;
  /** The list of the views; it alone scrolls when it does not fit. */
  children: ReactNode;
}

/** The section of the saved views in the sidebar: its own navigation landmark under the places. */
export function SavedViewNav({ collapsed, current, children }: SavedViewNavProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  if (!collapsed) {
    return (
      <nav aria-label="Views" className="mt-3 flex min-h-0 flex-col [@media(max-height:32rem)]:shrink-0">
        <Text variant="meta" render={<h2 className="shrink-0 truncate px-3.5 pb-1" />}>
          Views
        </Text>
        {/* The room of the focus ring, taken back outside, so the scroll box does not cut it. */}
        <div className="-m-1 min-h-0 overflow-y-auto p-1">{children}</div>
      </nav>
    );
  }
  return (
    <nav aria-label="Views" className="flex flex-col border-t border-border pt-1">
      <Button
        ref={button}
        icon={Bookmark}
        label="Views"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(NAVIGATION_ROW, current && 'bg-brand-soft')}
        onClick={() => {
          setAsked(true);
          setOpen((now) => !now);
        }}
      />
      {asked && (
        <Suspense fallback={null}>
          <SavedViewFlyout open={open} onOpenChange={setOpen} anchor={button}>
            {children}
          </SavedViewFlyout>
        </Suspense>
      )}
    </nav>
  );
}
