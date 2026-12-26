import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { NAVIGATION_ROW, navigationName } from './navigation-row';

type NavigationToggleProps = {
  /** The Sidebar is expanded (`true`, the button collapses it) or collapsed (`false`, the button expands it). */
  expanded: boolean;
  /** A click: the shell collapses or expands the Sidebar. */
  onToggle: () => void;
};

/** Collapses the Sidebar to its glyph column and expands it back. It is a row of the icon column: the glyph, and the name beside it that fades when collapsed. It names the navigation column it controls. */
export function NavigationToggle({ expanded, onToggle }: NavigationToggleProps) {
  const label = expanded ? 'Collapse navigation' : 'Expand navigation';
  return (
    <Button
      icon={expanded ? PanelLeftClose : PanelLeftOpen}
      label={label}
      // Expanded, the name is visible beside the glyph: no tooltip that repeats it.
      title={expanded ? undefined : label}
      aria-expanded={expanded}
      aria-controls={NAVIGATION_ID}
      className={NAVIGATION_ROW}
      onClick={onToggle}
    >
      <span className={navigationName(!expanded)}>{label}</span>
    </Button>
  );
}
