import { Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { MENU_SURFACE } from './menu-surface';
import { Text } from './text';
import { MESSAGES_ID } from './toast-region';

type ToastProps = {
  /** What happened, in one sentence. */
  message: string;
  /** The Undo button: leave it out for a message alone. */
  onUndo?: () => void;
  /** Undo is on its way: a second press would do nothing. */
  undoing?: boolean;
  /** The Dismiss button, and what a host calls when the time is up. */
  onDismiss: () => void;
};

/** Closes the message that shows now: there is one at a time, so the next one takes its place. */
let dismissShown: (() => void) | undefined;

/**
 * A small message: it says what happened and may offer Undo. It places itself in the `ToastRegion` of the app (the bottom corner, a
 * live region), so it moves nothing, and it dismisses the message that stood there. The host takes it away after a few seconds (or when
 * Dismiss is pressed); it is no modal and takes no focus.
 */
export function Toast({ message, onUndo, undoing = false, onDismiss }: ToastProps) {
  // `null`: no region around (a story of the message alone), it shows where it stands.
  const [region, setRegion] = useState<HTMLElement | null>();
  useLayoutEffect(() => setRegion(document.getElementById(MESSAGES_ID)), []);
  const latest = useRef(onDismiss);
  useEffect(() => {
    latest.current = onDismiss;
  });
  useEffect(() => {
    const mine = () => latest.current();
    dismissShown?.();
    dismissShown = mine;
    return () => {
      if (dismissShown === mine) dismissShown = undefined;
    };
  }, []);
  if (region === undefined) return null;
  const box = (
    <div className={cn(MENU_SURFACE, 'pointer-events-auto flex max-w-md items-center gap-3 p-3')}>
      <Text variant="body">{message}</Text>
      {onUndo && (
        <Button appearance="link" size="small" icon={Undo2} disabled={undoing} onClick={onUndo}>
          Undo
        </Button>
      )}
      <Button size="small" icon={X} label="Dismiss" onClick={onDismiss} />
    </div>
  );
  return region ? createPortal(box, region) : box;
}
