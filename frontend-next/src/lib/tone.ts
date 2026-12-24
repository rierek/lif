import type { CSSProperties } from 'react';
import { colorValue } from '@/lib/workflow';

// Catppuccin greys (text, subtext, overlay, surface, base) and an empty colour carry no meaning: they read as neutral.
const GREY = /^(?:text|subtext|overlay|surface|base)\d?$/;

/** A tone drawn as a glyph or icon: darkened on a light surface (`--tone-darken`) to reach 3:1. A `#rrggbb` colour is the owner's and stays as it is. */
function graphicColor(color: string) {
  const value = colorValue(color);
  return color.startsWith('#') ? value : `color-mix(in srgb, ${value} calc(100% - var(--tone-darken)), var(--tone-shade))`;
}

/**
 * The colour of a workflow entry for text (a salient priority name): none for a grey or empty colour, so the text keeps its role colour;
 * any other tone is darkened two and a half times as far as a glyph on a light surface, so the text reaches AA (4.5:1). A `#rrggbb`
 * colour is the owner's and stays as it is.
 */
export function textTone(color: string): CSSProperties | undefined {
  if (color === '' || GREY.test(color)) return undefined;
  if (color.startsWith('#')) return { color };
  return { color: `color-mix(in srgb, ${colorValue(color)} calc(100% - var(--tone-darken) * 2.5), var(--tone-shade))` };
}

/** The colour of a workflow entry as a class and an inline colour: neutral text for a grey, else the configured colour. `dim` always wins. */
export function toneProps(color: string, dim = false): { className: string; style?: CSSProperties } {
  if (dim) return { className: 'text-text-dim' };
  if (color === '' || GREY.test(color)) return { className: 'text-text-muted' };
  return { className: '', style: { color: graphicColor(color) } };
}
