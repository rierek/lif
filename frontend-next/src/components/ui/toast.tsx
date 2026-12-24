import { Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { MENU_SURFACE } from './menu-surface';
import { Text } from './text';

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

/**
 * A small message: it says what happened and may offer Undo. It stands in the `ToastRegion` of the page (the bottom corner, a live
 * region), so it moves nothing. The host takes it away after a few seconds (or when Dismiss is pressed); it is no modal and takes no focus.
 */
export function Toast({ message, onUndo, undoing = false, onDismiss }: ToastProps) {
  return (
    <div className={cn(MENU_SURFACE, 'pointer-events-auto flex max-w-md items-center gap-3 p-3')}>
      <Text variant="body">{message}</Text>
      {onUndo && (
        <Button appearance="link" size="small" icon={Undo2} disabled={undoing} className="pointer-coarse:min-h-11" onClick={onUndo}>
          Undo
        </Button>
      )}
      <Button size="small" icon={X} label="Dismiss" onClick={onDismiss} />
    </div>
  );
}
