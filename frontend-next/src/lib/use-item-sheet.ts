import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { useBreakpoint } from './breakpoints';
import { closeStep, OPENED_HERE } from './history';

/**
 * The item side sheet of a page, at `?item=<id>`. Opening from the closed state pushes a history entry (marked); switching replaces
 * it, so one Back closes however many items were read. Close undoes the open: back one step when the open added the entry, else a
 * replace. From a tablet up the sheet docks in the side column of the page's SplitView; on a phone it is modal.
 */
export function useItemSheet() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const itemId = (useSearch({ strict: false }) as { item?: string }).item ?? null;
  const desk = useBreakpoint() !== 'phone';
  const [dock, setDock] = useState<HTMLElement | null>(null);
  // The docked panel fills the column down to the end of the main area, so its bottom edge is on screen.
  const room = useRoomBelow(dock);
  const [expanded, setExpanded] = useState(false);
  // The sheet loads on the first open and stays mounted after it; its content keeps the last item while the panel leaves.
  const [shown, setShown] = useState(itemId);
  if (itemId !== null && itemId !== shown) setShown(itemId);
  // The column stays until the panel has left, so the sheet is not moved out of it (and re-mounted as a modal) while it exits.
  const [held, setHeld] = useState(itemId !== null);
  if (itemId !== null && !held) setHeld(true);

  const open = (id: string) =>
    navigate({ to: '.', search: (prev) => ({ ...prev, item: id }), ...(itemId ? { replace: true, state: true as const } : { state: OPENED_HERE }) });
  // `back()` is asynchronous and `item` stays until it lands, so a second close before that must not go back again.
  const closing = useRef(false);
  const close = () => {
    if (!itemId || closing.current) return;
    if (closeStep(history) === 'back') {
      closing.current = true;
      history.back();
    } else navigate({ to: '.', search: (prev) => ({ ...prev, item: undefined }), replace: true, state: true });
  };
  useEffect(() => {
    closing.current = false;
  }, [itemId]);

  return {
    /** The open item, from the URL. */
    itemId,
    /** The item the sheet shows (the last one while it leaves); null before the first open. */
    shown,
    /** The side column is held until the panel has left. */
    held,
    /** The sheet docks (tablet and up). */
    desk,
    /** The side column is there: docked and held. */
    docked: desk && held,
    dock,
    setDock,
    room,
    expanded,
    setExpanded,
    open,
    close,
    /** The panel has left: the side column may go. */
    onClosed: () => setHeld(false)
  };
}
