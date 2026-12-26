// Drawing and removing dependencies on the Waves board (beans-8gjn): what a person is doing to an arrow, and the writes. A link
// is written on the waiting item with its etag (`addBlockedBy`, `removeBlockedBy`), not through the field writer: only these
// mutations refuse a link that stands and remove one on both sides (D93). Loaded with the Waves view.
import { useEffect, useRef, useState } from 'react';
import type { DependencyBarState } from '@/components/waves/dependency-bar';
import { WRITES_OFF } from '@/lib/connection';
import { heldBack } from '@/lib/held-back';
import { ConflictError, mayBeWritten, NoAnswerError, WriteError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { addNotice } from '@/lib/notices';
import { duplicateOf, loopOf } from '@/lib/refusal';
import { itemWriter } from '@/lib/use-item-write';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { focusList } from '@/lib/use-return-focus';
import { blockersOf, wavesOf, type Arrow, type Board } from '@/lib/waves';

type Change = 'draw' | 'remove';

const HEADING: Record<Change, string> = { draw: 'Dependency not drawn. Nothing was changed.', remove: 'Dependency not removed.' };
const OTHER: Record<Change, Change> = { draw: 'remove', remove: 'draw' };
const MUTATION = { draw: 'addBlockedBy', remove: 'removeBlockedBy' } as const;

/** A link the server refused as a loop. */
export interface RefusedLoop {
  /** The IDs from one item back to it. */
  path: readonly string[];
  /** The title of the item that should have waited: the way leads back to it. */
  back: string;
}

/** What stands above the board after a change that did not happen, or may not have. */
export interface Refusal {
  tone: 'danger' | 'warning';
  heading?: string;
  message: string;
  /** "Apply again" after a conflict. */
  again?: () => void;
  loop?: RefusedLoop;
}

/** The message after a change, with the way back where there is one. */
export interface Said {
  id: number;
  message: string;
  undo?: () => void;
}

/** What the board shows and does for dependencies. */
export interface WaveEditing {
  /** Writes are on: cards show their handle. */
  editable: boolean;
  /** The blocker a person draws from, and the card they point at. */
  drawing: { from: string; over: string | null } | null;
  /** The arrow that is selected, and the card its walk began at. */
  selected: (Arrow & { card: string }) | null;
  /** The link being aimed at or stored: drawn dashed until the board has it. */
  preview: Arrow | null;
  /** The refused loop, while its refusal stands. */
  loop?: RefusedLoop;
  /** Starts to draw from card `from`. */
  start: (from: string) => void;
  /** The card the pointer or the focus is on while drawing; `null`: on none. */
  point: (over: string | null) => void;
  /** Draws from the blocker to card `to`; the blocker itself ends the mode. */
  pick: (to: string) => void;
  cancel: () => void;
  select: (arrow: Arrow | null, card?: string) => void;
  /** Removes the selected arrow. */
  remove: () => void;
  /** One step back out: drawing, then the selected arrow, then the refusal. `false`: nothing of this stood. */
  escape: () => boolean;
}

interface Options {
  /** The root of the board; a change ends what was started. `null`: no board that changes dependencies (a phone). */
  root: string | null;
  board: Board | undefined;
  /** Reads the board again and answers with it. */
  refresh: () => Promise<Board | undefined> | undefined;
}

let messages = 0;

/**
 * The focus goes to card `id` once the board shows it, unless the person has gone elsewhere: to the drawer or the toolbar, or on the
 * board to something else than `was`, which had the focus when they asked for what is done now.
 */
function focusCard(id: string, was = document.activeElement): void {
  requestAnimationFrame(() => {
    const at = document.activeElement;
    if (!at || at === document.body || (at === was && at.closest('[data-testid="wave-canvas"], [data-dependency-bar]'))) focusList(id);
  });
}

export function useDependencyWrite({ root, board, refresh }: Options) {
  const { rows } = useSnapshot();
  const connection = useConnectionState();
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  const [drawing, setDrawing] = useState<{ from: string; title: string; over: string | null } | null>(null);
  const [selected, setSelected] = useState<(Arrow & { card: string }) | null>(null);
  const [saving, setSaving] = useState<(Arrow & { change: Change; root: string | null }) | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [said, setSaid] = useState<Said | null>(null);

  // Another root: what was started on the board left with it.
  const [shownRoot, setShownRoot] = useState(root);
  if (shownRoot !== root) {
    setShownRoot(root);
    setDrawing(null);
    setSelected(null);
    setRefusal(null);
  }

  // Read by answers that come after later renders.
  const now = useRef({ root, board, rows, off, drawing, selected, refresh });
  now.current = { root, board, rows, off, drawing, selected, refresh };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const busy = useRef(false);

  const card = (id: string) => now.current.board?.nodes.find((node) => node.item.id === id)?.item;
  const titleOf = (id: string) => card(id)?.title ?? now.current.rows.get(id)?.title ?? id;
  const edgeOf = ({ from, to }: Arrow) => now.current.board?.edges.find((edge) => edge.from === from && edge.to === to);

  useEffect(() => {
    if (!board) return;
    const on = new Set(board.nodes.map((node) => node.item.id));
    if (drawing && !on.has(drawing.from)) {
      setDrawing(null);
      setRefusal({ tone: 'danger', heading: HEADING.draw, message: `“${drawing.title}” is no longer here.` });
    } else if (drawing?.over && !on.has(drawing.over)) setDrawing({ ...drawing, over: null });
    if (selected && !edgeOf(selected)) setSelected(null);
  }, [board]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new layout takes cards and arrows away

  const say = (message: string, undo?: () => void) => setSaid({ id: ++messages, message, undo });

  const sentence = (change: Change, { from, to }: Arrow, [a, b]: readonly string[], next: Board | undefined) => {
    if (change === 'remove') return `“${b}” no longer waits for “${a}”.`;
    const wave = next && wavesOf(next).find((entry) => entry.nodes.some((node) => node.item.id === to));
    return `“${b}” waits for “${a}”.${wave && !wave.loose ? ` Now in ${wave.title.toLowerCase()}.` : ''}`;
  };

  /** Writes the link on the waiting item and answers its new version. */
  const send = async (change: Change, { from, to }: Arrow, etag: string) => (await mutator[MUTATION[change]](to, etag, from)).etag;
  // The version of the card on the board, read anew after each write; the writer only says whether the item still exists.
  const versionOf = (id: string) => (itemWriter.version(id) === undefined ? undefined : card(id)?.etag);

  async function write(change: Change, arrow: Arrow, focus: string, at?: string): Promise<void> {
    if (busy.current) return;
    const { from, to } = arrow;
    const titles = [titleOf(from), titleOf(to)] as const;
    const [a, b] = titles;
    const here = now.current.root;
    const was = document.activeElement;
    /** A refusal stands above the board; once the person has left it, it is a notice of the app. */
    const refuse = (next: Refusal) => {
      if (alive.current && now.current.root === here) setRefusal(next);
      else addNotice([next.heading, next.message].filter(Boolean).join(' '));
    };
    const no = (message: string, loop?: RefusedLoop) => refuse({ tone: 'danger', heading: HEADING[change], message, loop });
    setRefusal(null);
    const reason = now.current.off ?? heldBack(to);
    if (reason) return no(reason);
    const etag = at ?? versionOf(to);
    if (etag === undefined) return no(card(to) ? `“${b}” is archived. It cannot be changed here.` : `“${b}” does not exist any more.`);
    busy.current = true;
    setSaving({ ...arrow, change, root: here });
    setSaid(null);
    try {
      const written = await send(change, arrow, etag);
      const next = await now.current.refresh();
      // Left for another view: a notice says it. On another root the message and its Undo still stand.
      if (!alive.current) return addNotice(sentence(change, arrow, titles, next));
      say(sentence(change, arrow, titles, next), () => void undo(change, arrow, written));
      if (now.current.root === here) focusCard(focus, was);
    } catch (error) {
      const link = sentence(change, arrow, titles, undefined);
      if (error instanceof ConflictError) {
        // The layout first: "Apply again" writes over what it shows.
        const next = await now.current.refresh();
        const fresh = next?.nodes.find((node) => node.item.id === to)?.item.etag;
        refuse({ tone: 'warning', message: `Nothing was changed. “${b}” changed on disk. Not saved: ${link}`, again: () => void write(change, arrow, focus, fresh) });
      } else if (error instanceof NoAnswerError) {
        refuse({ tone: 'warning', message: `${error.message} Sent: ${link}` });
        await now.current.refresh();
      } else {
        const server = error instanceof WriteError ? error.server : '';
        const duplicate = duplicateOf(server);
        const loop = loopOf(server);
        if (duplicate) {
          no(`“${a}” already blocks “${b}”.${duplicate.hidden ? ' The arrow was hidden as redundant.' : ''}`);
          await now.current.refresh();
          if (alive.current && now.current.root === here) setSelected({ ...arrow, card: to });
        } else if (loop) {
          const way = [...new Set(loop.path)].map((id) => `“${titleOf(id)}”`).join(', ');
          no(`“${a}” already waits for “${b}” (${way}). Remove one of these links first.${loop.note ? ` Note: ${loop.note}.` : ''}`, { path: loop.path, back: b });
        }
        else {
          no((error as Error).message);
          // Written in part: the next try needs what the files hold now.
          if (mayBeWritten(error)) await now.current.refresh();
        }
      }
    } finally {
      busy.current = false;
      setSaving(null);
    }
  }

  /** Writes the opposite link, over the version our write made only: the server refuses it when the item changed since. */
  async function undo(change: Change, arrow: Arrow, etag: string): Promise<void> {
    if (busy.current) return;
    const titles = [titleOf(arrow.from), titleOf(arrow.to)] as const;
    const tell = (message: string) => (alive.current ? say(message) : addNotice(message));
    const reason = now.current.off ?? heldBack(arrow.to);
    if (reason) return tell(`Nothing was undone. ${reason}`);
    busy.current = true;
    setSaving({ ...arrow, change: OTHER[change], root: now.current.root });
    try {
      await send(OTHER[change], arrow, etag);
      const next = await now.current.refresh();
      tell(sentence(OTHER[change], arrow, titles, next));
      // Only a lost focus goes to the card: with `u` it stays where the person is.
      focusCard(arrow.to, null);
    } catch (error) {
      if (mayBeWritten(error)) tell((error as Error).message);
      else tell(`Nothing was undone. ${error instanceof ConflictError ? `“${titles[1]}” changed since.` : (error as Error).message}`);
      await now.current.refresh();
    } finally {
      busy.current = false;
      setSaving(null);
    }
  }

  const start = (from: string) => {
    if (busy.current) return;
    setSelected(null);
    if (now.current.off) return setRefusal({ tone: 'danger', heading: HEADING.draw, message: now.current.off });
    setRefusal(null);
    setDrawing({ from, title: titleOf(from), over: null });
  };
  // The same object over the same card: the pointer moves often, and the board need not render anew.
  const point = (card: string | null) =>
    setDrawing((current) => {
      if (!current) return current;
      const over = card === current.from ? null : card;
      return over === current.over ? current : { ...current, over };
    });
  const cancel = () => {
    const from = now.current.drawing?.from;
    setDrawing(null);
    if (from) focusCard(from);
  };
  const pick = (to: string) => {
    const from = now.current.drawing?.from;
    if (!from) return;
    if (to === from) return cancel();
    setDrawing(null);
    void write('draw', { from, to }, to);
  };
  const select = (arrow: Arrow | null, at?: string) => setSelected(arrow && { from: arrow.from, to: arrow.to, card: at ?? arrow.to });
  const remove = () => {
    const arrow = now.current.selected;
    // What items inside two cards say is changed on those items.
    if (arrow && edgeOf(arrow)?.lifted === false) void write('remove', arrow, arrow.card);
  };
  const deselect = () => {
    const at = now.current.selected?.card;
    setSelected(null);
    if (at) focusCard(at);
  };
  const escape = () => {
    if (drawing) cancel();
    else if (selected) deselect();
    else if (refusal) setRefusal(null);
    else return false;
    return true;
  };

  let bar: DependencyBarState | undefined;
  const arrow = selected && edgeOf(selected);
  // A change on a board the person has left is not this board's.
  const pending = saving && saving.root === root ? saving : null;
  if (pending) bar = { kind: 'saving' };
  else if (drawing) {
    const { from, over } = drawing;
    const verdict = !over ? null : edgeOf({ from, to: over })?.lifted === false ? 'exists' : board && blockersOf(board, from).has(over) ? 'loop' : 'draw';
    bar = { kind: 'drawing', from: titleOf(from), over: over && verdict ? { title: titleOf(over), verdict } : undefined };
  } else if (arrow) bar = { kind: 'selected', from: titleOf(arrow.from), to: titleOf(arrow.to), lifted: arrow.lifted, off };

  const editing: WaveEditing = {
    editable: !off,
    drawing,
    selected,
    preview: pending?.change === 'draw' ? pending : drawing?.over ? { from: drawing.from, to: drawing.over } : null,
    loop: refusal?.loop,
    start,
    point,
    pick,
    cancel,
    select,
    remove,
    escape
  };
  return {
    editing,
    bar,
    barActions: { onDraw: () => drawing?.over && pick(drawing.over), onRemove: remove, onCancel: cancel, onClose: deselect },
    refusal,
    dismiss: () => setRefusal(null),
    said,
    quiet: () => setSaid(null),
    saving: !!saving
  };
}
