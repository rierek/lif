import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { useBreakpoint } from './breakpoints';
import { closeStep, OPENED_HERE } from './history';

const NONE: readonly string[] = [];
/** Showing items takes the form of a new item away (its `parent` goes with it, `stringifySearch`). */
const NO_FORM = { new: undefined };

/** The stack after an item is opened from step `from` of `path`: what stands right of `from` goes, an item already kept cuts back to it. */
function stepInto(path: readonly string[], id: string, from: number): readonly string[] {
  const kept = path.slice(0, from + 1);
  const at = kept.indexOf(id);
  return at >= 0 ? kept.slice(0, at + 1) : [...kept, id];
}

/**
 * How a list opens item `id` over the stack `path`: it becomes the only step. With one item open it takes its place and keeps the
 * history entry.
 */
export function openStep(path: readonly string[], id: string) {
  const search = (prev: object) => ({ ...prev, item: [id], ...NO_FORM });
  if (path.length === 0) return { search, state: OPENED_HERE };
  if (path.length === 1) return { search, replace: true, state: true as const };
  return { search, state: () => ({}) };
}

/**
 * The item side sheets of a page: a stack of items at `?item=<id>&item=<id>`, the first step first and the open one last. One more
 * step pushes a history entry (marked) and a close undoes it, so Back closes the top sheet and a reload restores the stack. Opening
 * from the list while one item is open replaces it; any other change (a click on an older step, a row of the list over a deeper stack)
 * is a new entry, so Back brings the stack back. Where the view keeps enough width beside them, the sheets dock in the side column of the
 * page's SplitView; else (a phone, a narrow tablet) the stack is one modal bottom sheet. The form of a new item (`?new=1`) takes the same column.
 */
export function useItemSheet(fits: boolean | null, editing: boolean) {
  const navigate = useNavigate();
  const { history } = useRouter();
  const { item: path = NONE, new: creating = false } = useSearch({ strict: false }) as { item?: readonly string[]; new?: boolean };
  const desk = useBreakpoint() !== 'phone';
  // A form keeps the mode it opened in: the other mode mounts the sheet anew, and what is typed goes with it (beans-ugtn). A phone has
  // no column, so a docked form in a window narrowed to a phone moves all the same.
  const form = editing || creating;
  const [kept, setKept] = useState<boolean | null>(null);
  if (!form && kept !== null) setKept(null);
  else if (form && kept === null && fits !== null) setKept(fits);
  // Not measured yet (null): the column stands until the width says otherwise, before the first paint.
  const docks = desk && (kept ?? fits ?? true);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  // The docked panel fills the column down to the end of the main area, so its bottom edge is on screen.
  const room = useRoomBelow(dock);
  const [expanded, setExpanded] = useState(false);
  // The sheets load on the first open and stay mounted after it; their content keeps the last stack while the panels leave.
  const [shown, setShown] = useState(path);
  // The form of a new item takes the sheets away at once, and leaves at once too.
  const stack = creating ? NONE : path.length > 0 ? path : shown;
  if (stack !== shown) setShown(stack);
  // The column stays until the panels have left, so the sheets are not moved out of it (and re-mounted as a modal) while they exit.
  const [held, setHeld] = useState(path.length > 0 || creating);
  const wanted = path.length > 0 || creating;
  if (wanted && !held) setHeld(true);
  // Nothing is left to leave: the form of a new item went.
  else if (!wanted && held && shown.length === 0) setHeld(false);

  const set = (next: readonly string[]) => ({ to: '.', search: (prev: object) => ({ ...prev, item: next.length > 0 ? next : undefined, ...NO_FORM }) }) as const;
  /** The list opens an item (`openStep`). */
  const open = (id: string) => void navigate({ to: '.', ...openStep(path, id) });
  /** A relation of step `from` opens: what stands right of it goes, then the item is the next step. */
  const openFrom = (id: string, from: number) => {
    const next = stepInto(path, id, from);
    if (next.length === path.length + 1) void navigate({ ...set(next), state: OPENED_HERE });
    else if (next.length !== path.length || next.some((step, at) => step !== path[at])) void navigate({ ...set(next), state: () => ({}) });
  };
  // `back()` is asynchronous and `item` stays until it lands, so a second close before that must not go back again.
  const closing = useRef(false);
  const top = path.length - 1;
  /** Closes the top step: back one entry when the open added it, else the entry is replaced by the stack without it. */
  const close = () => {
    if (path.length === 0 || closing.current) return;
    closing.current = true;
    if (closeStep(history) === 'back') history.back();
    else void navigate({ ...set(path.slice(0, top)), replace: true, state: true });
  };
  /** Keeps the first `count` steps. With all of them kept, a close that was held (Keep editing) is over. */
  const keep = (count: number) => {
    if (count >= path.length) {
      closing.current = false;
      return;
    }
    if (count === top) close();
    else void navigate({ ...set(path.slice(0, count)), state: () => ({}) });
  };
  const key = path.join('\n');
  useEffect(() => {
    closing.current = false;
  }, [key]);

  return {
    /** The form of a new item is asked for. */
    creating,
    /** The first step, from the URL: the item the list opened (null when none is open). */
    itemId: path[0] ?? null,
    /** The open stack, the first step first. */
    path,
    /** The stack the sheets show (the last one while they leave); empty before the first open. */
    shown,
    /** The side column is held until the panels have left. */
    held,
    /** Not a phone: rows have boxes and the views their desk parts. */
    desk,
    /** The sheets dock: not a phone, and the view fits beside one; while a form is open, as when it opened. */
    docks,
    /** The side column is there: docked and held. */
    docked: docks && held,
    dock,
    setDock,
    room,
    expanded,
    setExpanded,
    open,
    openFrom,
    close,
    keep,
    /** The panels have left: the side column may go. */
    onClosed: () => setHeld(false),
    /** The sheets go at once, without leaving: they never arrived. */
    drop: () => {
      setHeld(false);
      setShown(NONE);
    }
  };
}
