import { Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { MENU_KEY, MENU_SURFACE } from './menu-surface';
import { useSingleKeys } from '@/lib/single-keys';
import { Text } from './text';
import { MESSAGES_ID } from './toast-region';

type ToastProps = {
  /** What happened, in one sentence. */
  message: string;
  /** A second line under it, such as a file path; it breaks anywhere. */
  detail?: string;
  /** One way to look at what the message speaks of, beside Undo. */
  action?: { label: string; onClick: () => void };
  /** The Undo button: leave it out for a message alone. */
  onUndo?: () => void;
  /** Undo is on its way: a second press would do nothing, and the message stays until it is done. */
  undoing?: boolean;
  /**
   * A message the person did not ask for: it lets one that offers Undo, holds the focus or was not asked for either end first, and it
   * steps aside for an own one and comes back after it. `'first'`: it goes before the others that wait (a failure before news).
   */
  waits?: boolean | 'first';
  /** The Dismiss button, and what a host calls when the time is up. */
  onDismiss: () => void;
};

/** How long a message stays, in milliseconds. */
const SHOWN_MS = 10_000;

/** The message that shows now: there is one at a time. `keeps`: it was not asked for, so no other takes its place unseen. */
let current: { dismiss: () => void; holds: () => boolean; undoes: () => boolean; keeps: boolean; aside: () => void } | undefined;
/** The messages that wait for the current one to end, in the order of their turns. */
const waiting: (() => void)[] = [];

/** A newer change offers its Undo somewhere else (the bulk bar): the message with the older one ends, so `u` takes back the latest. */
export function endUndoMessage(): void {
  if (current?.undoes()) current.dismiss();
}

/**
 * A small message: it says what happened and may offer Undo. It places itself in the `ToastRegion` of the app (the bottom corner, a
 * live region), so it moves nothing, and it dismisses the message of an own action that stood there; one that was not asked for
 * (`waits`) steps aside instead and comes back with its full time. It asks its host to take it away after ten seconds, or when Dismiss
 * is pressed; the time stands still while the pointer or the focus is on it. It is no modal and takes no focus.
 */
export function Toast({ message, detail, action, onUndo, undoing = false, waits = false, onDismiss }: ToastProps) {
  const singleKeys = useSingleKeys();
  // `null`: no region around (a story of the message alone), it shows where it stands.
  const [region, setRegion] = useState<HTMLElement | null>();
  useLayoutEffect(() => setRegion(document.getElementById(MESSAGES_ID)), []);
  const [turn, setTurn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef({ onDismiss, onUndo });
  useEffect(() => {
    latest.current = { onDismiss, onUndo };
  });
  useEffect(() => {
    const me = {
      dismiss: () => latest.current.onDismiss(),
      holds: () => latest.current.onUndo !== undefined || !!box.current?.contains(document.activeElement),
      undoes: () => latest.current.onUndo !== undefined,
      keeps: waits !== false,
      // Back to the front of the line; its button that had the pointer or the focus goes, so no pause stays behind.
      aside: () => {
        waiting.unshift(take);
        setTurn(false);
        setHover(false);
        setFocus(false);
      }
    };
    const take = () => {
      if (current?.keeps) current.aside();
      else current?.dismiss();
      current = me;
      left.current = SHOWN_MS;
      setTurn(true);
    };
    if (waits && current && (current.holds() || current.keeps)) waiting[waits === 'first' ? 'unshift' : 'push'](take);
    else take();
    return () => {
      const queued = waiting.indexOf(take);
      if (queued >= 0) waiting.splice(queued, 1);
      if (current !== me) return;
      current = undefined;
      // Not at once: a message that takes the place of this one claims it first.
      queueMicrotask(() => {
        if (!current) waiting.shift()?.();
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the turn is taken once, when the message appears
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const held = hover || focus;
  const left = useRef(SHOWN_MS);
  // The ten seconds start when the message shows, and again with a new sentence. That ends a pause too: a button that had the pointer or
  // the focus may be gone with the old sentence, and then no leave and no blur come (a tap, Safari).
  useEffect(() => {
    left.current = SHOWN_MS;
    setHover(false);
    setFocus(false);
  }, [message, undoing]);
  // While the pointer or the focus is on the message its time stands still.
  useEffect(() => {
    if (!turn || undoing || held) return;
    const from = Date.now();
    const timer = setTimeout(() => latest.current.onDismiss(), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - from;
    };
  }, [turn, message, undoing, held]);
  if (region === undefined || !turn) return null;
  const shown = (
    <div
      ref={box}
      className={cn(MENU_SURFACE, 'pointer-events-auto flex max-w-md flex-wrap items-center justify-end gap-3 p-3')}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => setFocus(event.currentTarget.contains(event.relatedTarget))}
    >
      {/* The buttons go under the sentence where there is no room beside it. */}
      <div className="grid min-w-48 flex-[1_1_12rem] gap-1">
        <Text variant="body">{message}</Text>
        {detail && (
          <Text variant="meta">
            <span className="break-all">{detail}</span>
          </Text>
        )}
      </div>
      {/* One group: where they do not fit beside the sentence, they go under it together. */}
      <div className="flex items-center gap-3">
        {action && (
          <Button appearance="link" size="small" className="pointer-coarse:min-h-11" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
        {onUndo && (
          <Button appearance="link" size="small" icon={Undo2} disabled={undoing} className="pointer-coarse:min-h-11" data-undo="" aria-keyshortcuts={singleKeys ? 'u' : undefined} onClick={onUndo}>
            Undo
            <kbd aria-hidden data-single-key className={MENU_KEY}>
              u
            </kbd>
          </Button>
        )}
        <Button size="small" icon={X} label="Dismiss" onClick={onDismiss} />
      </div>
    </div>
  );
  return region ? createPortal(shown, region) : shown;
}
