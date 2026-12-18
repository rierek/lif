import type { CSSProperties } from 'react';
import { colorValue } from '@/lib/workflow';

// Catppuccin greys (text, subtext, overlay, surface, base) and an empty colour carry no meaning: they read as neutral.
const GREY = /^(?:text|subtext|overlay|surface|base)\d?$/;

/** The colour of a workflow entry as a class and an inline colour: neutral text for a grey, else the configured colour. `dim` always wins. */
export function toneProps(color: string, dim = false): { className: string; style?: CSSProperties } {
  if (dim) return { className: 'text-text-dim' };
  if (color === '' || GREY.test(color)) return { className: 'text-text-muted' };
  return { className: '', style: { color: colorValue(color) } };
}
