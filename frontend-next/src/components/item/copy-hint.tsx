import { Text } from '@/components/ui/text';
import { MENU_KEY, MENU_SURFACE } from '@/components/ui/menu-surface';
import { cn } from '@/lib/utils';

type CopyHintProps = {
  /** The formats on offer: the second key and the name of each, and why one is off (its key then does nothing). */
  formats: readonly { second: string; label: string; off?: string }[];
  /** What would be copied: an item title, or "3 items". */
  of: string;
};

/** The second keys of the `y` chord, while it waits for one. It takes no focus: the next key picks, any other one cancels. */
export function CopyHint({ formats, of }: CopyHintProps) {
  return (
    <div className={cn(MENU_SURFACE, 'pointer-events-auto grid max-w-sm gap-1 p-3')}>
      <Text variant="label" truncate>
        Copy {of}
      </Text>
      <ul className="grid gap-0.5">
        {formats.map((format) => (
          <li key={format.second} className="flex items-center gap-2">
            {/* The hint answers a key press, so it prints its keys also on a touch screen with a keyboard. */}
            <kbd className={cn(MENU_KEY, 'pointer-coarse:inline')}>{format.second}</kbd>
            <span className="grid">
              <Text variant="body" tone={format.off ? 'dim' : undefined}>
                {format.label}
              </Text>
              {format.off && <Text variant="meta">{format.off}</Text>}
            </span>
          </li>
        ))}
      </ul>
      <Text variant="meta">Press a key. Esc cancels.</Text>
    </div>
  );
}
