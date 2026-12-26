import { Drawer, DrawerContent, DrawerHeader } from '@/components/ui/drawer';
import { loadViews, publish, useOpenView } from './store';
import { SavedViewList } from './saved-view-list';

const LABELS = { close: 'Close', fullscreen: 'Expand', exitFullscreen: 'Exit full screen' };

export interface SavedViewsSheetProps {
  /** Whether the sheet shows. */
  open: boolean;
  /** Close, Escape, a swipe down, a press on the scrim, or an entry opened. */
  onOpenChange: (open: boolean) => void;
}

/** The views on a phone: a sheet from the bottom, "Items" first and then the views; a tap opens one and closes the sheet. */
export function SavedViewsSheet({ open, onOpenChange }: SavedViewsSheetProps) {
  const { views, home, error, view } = useOpenView();
  const change = (next: boolean) => {
    // A rename goes with the sheet it stands in.
    if (!next) publish({ renaming: null });
    onOpenChange(next);
  };
  return (
    <Drawer side="bottom" open={open} onOpenChange={change}>
      <DrawerContent data-sheet-covers="">
        <DrawerHeader labels={LABELS}>Views</DrawerHeader>
        <SavedViewList withItems views={views} home={home} currentId={view?.id ?? null} error={error} onRetry={() => void loadViews()} manage onOpen={() => change(false)} onDeleted={() => change(false)} />
      </DrawerContent>
    </Drawer>
  );
}
