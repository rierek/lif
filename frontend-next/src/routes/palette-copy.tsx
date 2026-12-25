import { Copy } from 'lucide-react';
import { Icon } from '@/components/ui/icon';
import { copyItems } from '@/lib/copy';
import { formatsFor } from '@/lib/copy-formats';
import { interaction } from '@/lib/interactions';
import type { Entry } from './palette-item';

/** The formats of Copy for `ids`, as palette rows: in the step "Copy" and found by name. `close` closes the palette. */
export const copyRows = (ids: readonly string[], close: () => void): Entry[] =>
  formatsFor(ids).map((format) => ({
    id: format.id,
    name: format.label,
    off: format.off,
    // Enter must not run a lesser match in its stead.
    hold: !!format.off,
    other: interaction('copy.id').other,
    icon: <Icon glyph={Copy} />,
    keyHint: format.keys[0],
    onRun: () => {
      close();
      // In the press: the clipboard is written from it.
      copyItems(ids, format.id);
    }
  }));
