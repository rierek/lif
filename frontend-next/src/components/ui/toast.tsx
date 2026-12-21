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
 * A small message in the bottom corner of the page: it says what happened, may offer Undo, and does not move the page. The host
 * takes it away after a few seconds (or when Dismiss is pressed); it is no modal and takes no focus. On a phone it stands above the
 * bottom bar, on a desktop beside the navigation.
 */
export function Toast({ message, onUndo, undoing = false, onDismiss }: ToastProps) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 md:inset-x-auto md:bottom-4 md:left-64">
      <div className={cn(MENU_SURFACE, 'pointer-events-auto flex max-w-md items-center gap-3 p-3')}>
        <Text variant="body">{message}</Text>
        {onUndo && (
          <Button appearance="link" size="small" icon={Undo2} disabled={undoing} onClick={onUndo}>
            Undo
          </Button>
        )}
        <Button size="small" icon={X} label="Dismiss" onClick={onDismiss} />
      </div>
    </div>
  );
}
