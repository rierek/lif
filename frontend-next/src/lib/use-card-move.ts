// The move of a card on the Board: one command for the drop and for Shift with an arrow. It loads with the board.
import { useEffect, useMemo, useRef, useState } from 'react';
import { laneOfCard, moveTarget, type BoardLane } from '@/lib/board';
import { WRITES_OFF, type ConnectionState } from '@/lib/connection';
import { focusReturn } from '@/lib/focus-back';
import { heldBack, holdUntilListed } from '@/lib/held-back';
import { liveStore, type Row } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import { shortTitle } from '@/lib/palette';
import { undoWrite, writeItem, type Written } from '@/lib/palette-write';
import { itemWriter } from '@/lib/use-item-write';
import type { Workflow } from '@/lib/workflow';

/** The version of a card as a write is made against: what a move "saw" when it began. */
export const versionOf = (row: Row): string => itemWriter.version(row.id) ?? row.etag;

/** A card put somewhere: the change, the lane it went to, and the version of the card when the move began. */
export interface Drop {
  /** The card as the board showed it. */
  card: Row;
  patch: { status: string };
  /** `null`: the lane the card is in. */
  place: { lane: string | null };
  seen: string;
  /** Where the focus returns when a dialog asked and closed. */
  opener: HTMLElement | null;
}

/** How a move ended. `cancelled`: nothing was to do, or the person cancelled the dialog. */
export type Dropped = { kind: 'done' } | { kind: 'refused' | 'conflict'; reason: string } | { kind: 'cancelled' };

export interface MoveBanner {
  message: string;
  /** The card changed meanwhile: the same move on the present version. */
  again?: () => void;
  dismiss: () => void;
}

interface Said {
  count: number;
  message: string;
  undo?: () => void;
}

/** The status and the age a card shows while its write runs, over the version it was made against. */
export interface Moving {
  status: string;
  etag: string;
  at: string;
}

/** The cards as they show while their writes run; an overlay ends with the first other version of its card. */
export function shownOver(moving: ReadonlyMap<string, Moving>): ((row: Row) => Row) | undefined {
  if (moving.size === 0) return undefined;
  return (row) => {
    const at = moving.get(row.id);
    return at && at.etag === row.etag ? { ...row, status: at.status, updatedAt: at.at } : row;
  };
}

interface MoveHost {
  /** The lanes of the board as they are now. */
  lanes: () => readonly BoardLane[];
  workflow: () => Pick<Workflow, 'status'>;
  connection: () => ConnectionState;
  /** Opens the Complete or Scrap dialog of the page; answers whether the item was closed. */
  ask: (kind: 'complete' | 'scrap', id: string, opener: HTMLElement | null) => Promise<boolean>;
  /** Lays the card of `id` over its row, or takes that away. */
  moving: (id: string, overlay: Moving | null) => void;
  say: (message: string, undo?: () => void) => void;
  banner: (banner: Omit<MoveBanner, 'dismiss'> & { id: string } | null) => void;
  undoing: (on: boolean) => void;
  /** The board was left: what is still to say is told on whatever page is open. */
  left: () => boolean;
  /** Puts the focus back on the card of `id` once the screen shows what was done, if it was lost. */
  focus: (id: string) => void;
}

/** The commands of the move, without React. */
export function createCardMove(host: MoveHost) {
  const tell = (message: string, undo?: () => void) => (host.left() ? addNotice(message) : host.say(message, undo));

  const undoOf = (written: Written) => {
    let sent = false;
    return async () => {
      if (sent) return;
      sent = true;
      host.undoing(true);
      const { id } = written.before;
      // Held until the list shows the card where it was: only then can it take the focus again.
      const result = await holdUntilListed(id, () => {
        const row = itemWriter.version(id) === undefined ? undefined : liveStore.getSnapshot().rows.get(id);
        return undoWrite(itemWriter, written, row);
      });
      tell(result);
      host.undoing(false);
      // The Undo button is gone with its message: the focus goes back to the card.
      host.focus(id);
    };
  };

  const move = async (drop: Drop): Promise<Dropped> => {
    const { id } = drop.card;
    const name = `“${shortTitle(drop.card.title)}”`;
    const { status } = drop.patch;
    host.banner(null);
    const warn = (message: string, again?: () => void) => (host.left() ? addNotice(message) : host.banner({ id, message, again }));
    const row = liveStore.getSnapshot().rows.get(id);
    if (!row) {
      const reason = `${name} is no longer here.`;
      tell(reason);
      return { kind: 'refused', reason };
    }
    // Put back where it stands: nothing is meant, so nothing is said.
    if (drop.place.lane === null && status === drop.card.status) return { kind: 'cancelled' };
    const connection = host.connection();
    const off = connection === 'live' ? heldBack(id) : WRITES_OFF[connection];
    if (off) {
      const reason = `Nothing was changed. ${off === 'Saving…' ? 'A change of this item is still on its way.' : off}`;
      warn(`${name}: ${reason}`);
      return { kind: 'refused', reason };
    }
    const again = () => {
      const now = liveStore.getSnapshot().rows.get(id);
      void move({ ...drop, card: now ?? drop.card, seen: now ? versionOf(now) : drop.seen });
      host.focus(id);
    };
    // Before the lane: a change meanwhile may have moved the card into another one, or off the board.
    if (versionOf(row) !== drop.seen) {
      const reason = 'Nothing was changed. The item changed on disk.';
      warn(`${name}: ${reason}`, again);
      return { kind: 'conflict', reason };
    }
    const lanes = host.lanes();
    const from = laneOfCard(lanes, id);
    const to = drop.place.lane === null ? from : lanes.find((lane) => lane.key === drop.place.lane);
    if (drop.place.lane !== null && (!from || !to)) {
      const reason = 'Nothing was changed. The board changed during the move.';
      warn(`${name}: ${reason}`);
      return { kind: 'refused', reason };
    }
    const workflow = host.workflow();
    const target = moveTarget(row, from, to, workflow.status(status), workflow);
    if (target.kind === 'same') return { kind: 'cancelled' };
    if (target.kind === 'refused') {
      tell(`${name} stays in “${from?.heading?.label ?? row.status}”. ${target.text}`);
      return { kind: 'refused', reason: target.text };
    }
    if (target.kind !== 'write') return (await host.ask(target.kind, id, drop.opener)) ? { kind: 'done' } : { kind: 'cancelled' };

    host.moving(id, { status, etag: row.etag, at: new Date().toISOString() });
    // Held until the list has the new version: a move made before that would be judged on the old card.
    const written = await holdUntilListed(id, () => writeItem(itemWriter, row, drop.patch));
    host.moving(id, null);
    if ('version' in written) {
      tell(`Set status of ${name} to ${status}.`, undoOf(written));
      return { kind: 'done' };
    }
    warn(`${name}: ${written.message}`, written.again ? again : undefined);
    return { kind: written.again ? 'conflict' : 'refused', reason: written.message };
  };

  return { move };
}

type Options = { [K in 'lanes' | 'ask']: MoveHost[K] } & { workflow: Pick<Workflow, 'status'>; connection: ConnectionState };

export function useCardMove(options: Options) {
  const [moving, setMoving] = useState<ReadonlyMap<string, Moving>>(() => new Map());
  const [said, setSaid] = useState<Said | null>(null);
  const [banner, setBanner] = useState<(Omit<MoveBanner, 'dismiss'> & { id: string }) | null>(null);
  const [undoing, setUndoing] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  const [commands] = useState(() =>
    createCardMove({
      lanes: () => latest.current.lanes(),
      workflow: () => latest.current.workflow,
      connection: () => latest.current.connection,
      ask: (kind, id, opener) => latest.current.ask(kind, id, opener),
      moving: (id, overlay) =>
        setMoving((now) => {
          const next = new Map(now);
          if (overlay) next.set(id, overlay);
          else next.delete(id);
          return next;
        }),
      say: (message, undo) => setSaid((last) => ({ message, undo, count: (last?.count ?? 0) + 1 })),
      banner: setBanner,
      undoing: setUndoing,
      left: () => left.current,
      focus: (id) => focusReturn(null).back(id, false)
    })
  );
  // Its identity changes with the overlays only: the board is built anew when it does.
  const shown = useMemo(() => shownOver(moving), [moving]);

  return {
    move: commands.move,
    dismissSaid: () => setSaid(null),
    shown,
    said,
    undoing,
    banner: banner && {
      message: banner.message,
      again: banner.again,
      // The banner leaves with its button: the card it speaks of takes the focus.
      dismiss: () => {
        setBanner(null);
        focusReturn(null).back(banner.id, false);
      }
    }
  };
}
