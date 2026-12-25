// The move of a card on the Board: one command for the drop and for Shift with an arrow. It loads with the board.
import { useEffect, useMemo, useRef, useState } from 'react';
import { versioned } from '@/lib/arrived';
import { laneOfCard, moveTarget, type BoardLane } from '@/lib/board';
import { WRITES_OFF, type ConnectionState } from '@/lib/connection';
import { heldBack } from '@/lib/held-back';
import { liveStore, type Row } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import { focusReturn } from '@/lib/focus-back';
import { shortTitle } from '@/lib/palette';
import { undoWrite, writeItem, type Written } from '@/lib/palette-write';
import { itemWriter } from '@/lib/use-item-write';
import type { Workflow } from '@/lib/workflow';

/** The version of a card as a write is made against: what a move "saw" when it began. */
export const versionOf = (row: Row): string => itemWriter.version(row.id) ?? row.etag;

/** A card put somewhere: the change, the cell it went to, and the version of the card when the move began. */
export interface Drop {
  card: Row;
  patch: { status: string };
  place: { lane: string };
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
interface Moving {
  status: string;
  etag: string;
  at: string;
}

interface Options {
  /** The lanes of the board as they are now. */
  lanes: () => readonly BoardLane[];
  workflow: Pick<Workflow, 'status'>;
  connection: ConnectionState;
  /** Opens the Complete or Scrap dialog of the page; answers whether the item was closed. */
  ask: (kind: 'complete' | 'scrap', id: string, opener: HTMLElement | null) => Promise<boolean>;
}

export function useCardMove(options: Options) {
  const [moving, setMoving] = useState<ReadonlyMap<string, Moving>>(() => new Map());
  const [said, setSaid] = useState<Said | null>(null);
  const [banner, setBanner] = useState<Omit<MoveBanner, 'dismiss'> | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const [undoing, setUndoing] = useState(false);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  /** A message for a person who may have left the board. */
  const tell = (message: string, undo?: () => void) => {
    if (left.current) return addNotice(message);
    setSaid((last) => ({ message, undo, count: (last?.count ?? 0) + 1 }));
  };
  const warn = (message: string, again?: () => void) => {
    if (left.current) return addNotice(message);
    setBanner({ message, again });
  };

  const undoOf = (written: Written) => {
    let sent = false;
    return async () => {
      if (sent) return;
      sent = true;
      setUndoing(true);
      const { id } = written.before;
      const row = itemWriter.version(id) === undefined ? undefined : liveStore.getSnapshot().rows.get(id);
      tell(await undoWrite(itemWriter, written, row));
      setUndoing(false);
      // The Undo button is gone with its message: the focus goes back to the card.
      focusReturn(null).back(id, false);
    };
  };

  const move = async (drop: Drop): Promise<Dropped> => {
    const { lanes, workflow, connection, ask } = latest.current;
    const { id } = drop.card;
    const name = `“${shortTitle(drop.card.title)}”`;
    setBanner(null);
    const row = liveStore.getSnapshot().rows.get(id);
    const shownLanes = lanes();
    const from = laneOfCard(shownLanes, id);
    const to = shownLanes.find((lane) => lane.key === drop.place.lane);
    if (!row || !from || !to) {
      const reason = `${name} is no longer here.`;
      tell(reason);
      return { kind: 'refused', reason };
    }
    const target = moveTarget(row, from, to, workflow.status(drop.patch.status), workflow);
    if (target.kind === 'same') return { kind: 'cancelled' };
    if (target.kind === 'refused') {
      tell(`${name} stays in “${from.heading?.label ?? row.status}”. ${target.text}`);
      return { kind: 'refused', reason: target.text };
    }
    const off = connection === 'live' ? heldBack(id) : WRITES_OFF[connection];
    if (off) {
      const reason = `Nothing was changed. ${off === 'Saving…' ? 'A change of this item is still on its way.' : off}`;
      warn(`${name}: ${reason}`);
      return { kind: 'refused', reason };
    }
    const again = () => {
      const now = liveStore.getSnapshot().rows.get(id);
      void move({ ...drop, card: now ?? drop.card, seen: now ? versionOf(now) : drop.seen });
    };
    if (versionOf(row) !== drop.seen) {
      const reason = 'Nothing was changed. The item changed on disk.';
      warn(`${name}: ${reason}`, again);
      return { kind: 'conflict', reason };
    }
    if (target.kind !== 'write') return (await ask(target.kind, id, drop.opener)) ? { kind: 'done' } : { kind: 'cancelled' };

    const overlay: Moving = { status: drop.patch.status, etag: row.etag, at: new Date().toISOString() };
    setMoving((now) => new Map(now).set(id, overlay));
    const back = () => setMoving((now) => new Map([...now].filter(([key]) => key !== id)));
    const written = await writeItem(itemWriter, row, drop.patch);
    if ('version' in written) {
      // The overlay holds until the list shows the new version, so the card never jumps back in between.
      void versioned(id, written.version).then(back);
      tell(`Set status of ${name} to ${drop.patch.status}.`, undoOf(written));
      return { kind: 'done' };
    }
    back();
    warn(`${name}: ${written.message}`, written.again ? again : undefined);
    return { kind: written.again ? 'conflict' : 'refused', reason: written.message };
  };

  // Its identity changes with the overlays only: the board is built anew when it does.
  const shown = useMemo(
    () =>
      moving.size === 0
        ? undefined
        : (row: Row): Row => {
            const at = moving.get(row.id);
            return at && at.etag === row.etag ? { ...row, status: at.status, updatedAt: at.at } : row;
          },
    [moving]
  );
  const latestMove = useRef(move);
  latestMove.current = move;
  const calls = useMemo(
    () => ({
      move: (drop: Drop) => latestMove.current(drop),
      dismissSaid: () => setSaid(null),
      dismissBanner: () => setBanner(null)
    }),
    []
  );

  return {
    ...calls,
    /** The cards as they show while their write runs. */
    shown,
    said,
    undoing,
    banner: banner && { ...banner, dismiss: calls.dismissBanner }
  };
}
