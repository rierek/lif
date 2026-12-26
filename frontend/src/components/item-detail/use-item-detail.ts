import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocked, useBlockedSettled } from '@/lib/blocked';
import type { Row } from '@/lib/live-store';
import { useConnectionState, useItem, useSnapshot } from '@/lib/use-items';
import { ancestors, linkedTo, nextAsk, type Asked } from './item-detail-model';
import { useItemBody } from './use-item-body';

const NOTHING: ReadonlySet<string> = new Set();

/**
 * The open item, for the read view and the edit form of its sheet: one query, sent again when something it shows changed, the chain
 * of its ancestors, and the remote media the person loaded. An item that left the list is asked again, so the server says what became
 * of it, unless a form is `editing` it: that keeps what it has and asks for nothing.
 */
export function useItemDetail(id: string, editing = false) {
  const stored = useItem(id);
  const { rows } = useSnapshot();
  const blocked = useBlocked(id);
  const ready = useBlockedSettled();
  const [seen, setSeen] = useState(false);
  if (stored && !seen) setSeen(true);
  const [{ data, error }, refetch] = useItemBody(id, seen && !stored && !editing ? 'gone' : 'here');
  const item = data?.item ?? undefined;
  const row: Row | undefined = stored ?? item;
  // The answer of an archived item that is in the list again: its file moved without a new version, so nothing else asks.
  const movedBack = stored !== undefined && item?.archived === true;
  useEffect(() => {
    if (movedBack) refetch();
  }, [movedBack, refetch]);

  const chain = useMemo(() => ancestors(rows, id, row?.parentId), [rows, id, row?.parentId]);
  // The store changes that the body answer goes by, but the item's own etag does not: the blocked set, another item's link to
  // this one, the status and links of an ancestor, the status of an active blocker.
  const linked = useMemo(() => linkedTo(rows, id), [rows, id]);
  const outer = `${blocked}|${linked}|${chain.map((a) => `${a.id}:${a.row?.status}:${a.row?.blockedByIds}:${a.row?.blockingIds}`).join(';')}`;
  const active = item ? item.activeBlockers.map((b) => `${b.id}:${rows.get(b.id)?.status}`).join(';') : null;
  // One stored change is one ask at most: `nextAsk` holds the rule (beans-badv).
  const asked = useRef<Asked | null>(null);
  useEffect(() => {
    const { ask, last } = nextAsk(asked.current, { ready, outer, active, etag: stored?.etag, answer: item, answerEtag: item?.etag });
    asked.current = last;
    if (ask) refetch();
  }, [ready, stored?.etag, item, outer, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // A load that failed while the server was away is asked again when it is back.
  const connection = useConnectionState();
  useEffect(() => {
    if (connection === 'live' && error) refetch();
  }, [connection]); // eslint-disable-line react-hooks/exhaustive-deps -- once per return: an error of a live server waits for "Try again"

  // What a person loaded stays loaded in both views until the drawer closes.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(NOTHING);
  const load = useCallback((key: string) => setLoaded((prev) => new Set(prev).add(key)), []);
  const forget = useCallback(() => setLoaded(NOTHING), []);
  return { stored, rows, data, error, item, row, chain, refetch, loaded, load, forget };
}

export type ItemDetail = ReturnType<typeof useItemDetail>;
