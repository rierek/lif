import { Search } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { interactionLabel } from '@/lib/interaction-core';
import { useSingleKeys } from '@/lib/single-keys';

export type SearchBoxProps = {
  /**
   * Open the command palette; `text` is what was typed on the box, to stand in its field. `before` had the focus before the box took
   * it: the palette acts on the item there.
   */
  onFind: (text: string, before?: Element) => void;
  /** Load the code of the palette ahead of the press. */
  onPreload?: () => void;
};

/**
 * The visible entry of the command palette in the top bar: it looks like a field and is a button, with no text or results of its own.
 * A character typed on it opens the palette with that character, so who takes it for a field runs no single-letter key.
 */
export function SearchBox({ onFind, onPreload }: SearchBoxProps) {
  const before = useRef<Element>(undefined);
  const singleKeys = useSingleKeys();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    onFind(event.key === ':' ? '' : event.key, before.current);
  };
  return (
    <Button
      appearance="outline"
      icon={Search}
      aria-keyshortcuts={singleKeys ? 'Control+K Meta+K :' : 'Control+K Meta+K'}
      // On a phone it takes the room between the word mark and the connection state.
      className="min-w-0 shrink justify-start max-md:flex-1 md:w-80"
      // A press on it passes a modal side sheet lying over the page (`SideSheet`).
      data-over-sheet
      // Pressed for the person by the sheet it has no focus, and what had it before is what has it now.
      onClick={(event) => onFind('', document.activeElement === event.currentTarget ? before.current : undefined)}
      onKeyDown={onKeyDown}
      onFocus={(event) => {
        before.current = event.relatedTarget ?? undefined;
        onPreload?.();
      }}
      onPointerEnter={onPreload}
    >
      <span className="truncate text-text-muted">{interactionLabel('app.palette')}</span>
      <kbd aria-hidden className="ml-auto font-mono text-xs text-text-muted max-md:hidden pointer-coarse:hidden">
        {/Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}
      </kbd>
    </Button>
  );
}
