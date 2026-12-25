import { Copy } from 'lucide-react';
import { Icon } from '@/components/ui/icon';
import { copyItems } from '@/lib/copy';
import { copyFormats } from '@/lib/interaction-core';
import { interaction } from '@/lib/interactions';
import type { Entry } from './palette-item';

/** The formats of Copy for `ids`, as palette rows: in the step "Copy" and found by name. `close` closes the palette. */
export const copyRows = (ids: readonly string[], close: () => void): Entry[] =>
  copyFormats(ids.length).map((format) => ({
    id: format.id,
    name: format.label,
    other: interaction('copy.id').other,
    icon: <Icon glyph={Copy} />,
    keyHint: format.keys[0],
    onRun: () => {
      close();
      // In the press: the clipboard is written from it.
      copyItems(ids, format.id);
    }
  }));
