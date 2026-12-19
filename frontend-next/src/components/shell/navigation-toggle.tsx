import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';

type NavigationToggleProps = {
  /** The sidebar shows (`true`, the button collapses it to the rail) or the rail (`false`, the button expands it). */
  expanded: boolean;
  /** A click: the shell switches between Sidebar and NavigationRail. */
  onToggle: () => void;
  /** Take the focus when it mounts: after a toggle the other navigation mounts, and its toggle keeps the person's place. */
  autoFocus?: boolean;
};

/** Collapses the sidebar to the narrow rail and expands it back. It names the navigation column it controls. */
export function NavigationToggle({ expanded, onToggle, autoFocus }: NavigationToggleProps) {
  return (
    <Button
      icon={expanded ? PanelLeftClose : PanelLeftOpen}
      label={expanded ? 'Collapse navigation' : 'Expand navigation'}
      aria-expanded={expanded}
      aria-controls={NAVIGATION_ID}
      autoFocus={autoFocus}
      onClick={onToggle}
    />
  );
}
