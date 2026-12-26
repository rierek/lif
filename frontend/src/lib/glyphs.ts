import { ArrowDown, ArrowDownToLine, Box, Bug, ClipboardList, createLucideIcon, EllipsisVertical, Flag, Layers, Shapes, type LucideIcon, type LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';

/**
 * A glyph the Icon atom draws: a lucide icon, a lif glyph made with `createLucideIcon`, or (FEK copies only) an own SVG
 * component. Every lif glyph has one shape and one way to render.
 */
export type Glyph = LucideIcon | ComponentType<LucideProps>;

// The three dots of a menu. Named here so their code sits with the glyphs of the first load: a part that draws them at startup would
// else fetch one more file.
export const MORE = EllipsisVertical;

// The status shapes, drawn on 16 px like the type icons beside them: a 1.5 stroke, round caps.
const line = { strokeWidth: 1.5 };
const fill = { fill: 'currentColor', stroke: 'none' };
// The mark on a filled disc takes the page colour, so it reads as cut out.
const cut = { stroke: 'var(--canvas)', strokeWidth: 1.5 };
const status = (name: string, node: Parameters<typeof createLucideIcon>[1]) => createLucideIcon({ name: `status-${name}`, size: 16, node });

/** The status shapes: the ladder of the open statuses, a check for the first archive status, a cross for further ones. */
export const STATUS_GLYPHS = {
  half: status('half', [
    ['circle', { cx: 8, cy: 8, r: 6, ...line, key: 'ring' }],
    ['path', { d: 'M8 4a4 4 0 0 1 0 8z', ...fill, key: 'half' }]
  ]),
  empty: status('empty', [['circle', { cx: 8, cy: 8, r: 6, ...line, key: 'ring' }]]),
  dashed: status('dashed', [['circle', { cx: 8, cy: 8, r: 6, strokeDasharray: '2.4 2.4', ...line, key: 'ring' }]]),
  'three-quarter': status('three-quarter', [
    ['circle', { cx: 8, cy: 8, r: 6, ...line, key: 'ring' }],
    ['path', { d: 'M8 4a4 4 0 1 1-4 4h4z', ...fill, key: 'three-quarter' }]
  ]),
  ring: status('ring', [['circle', { cx: 8, cy: 8, r: 5.25, strokeWidth: 3, key: 'ring' }]]),
  check: status('check', [
    ['circle', { cx: 8, cy: 8, r: 6.5, ...fill, key: 'disc' }],
    ['path', { d: 'M5.25 8.25 7.25 10.25 10.75 6', strokeLinejoin: 'miter', ...cut, key: 'mark' }]
  ]),
  cross: status('cross', [
    ['circle', { cx: 8, cy: 8, r: 6.5, ...fill, key: 'disc' }],
    ['path', { d: 'M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5', ...cut, key: 'mark' }]
  ])
} satisfies Record<string, LucideIcon>;

// The shape ladder of the statuses that are not archived, in config order. The last shape repeats for more statuses.
const LADDER = [STATUS_GLYPHS.half, STATUS_GLYPHS.empty, STATUS_GLYPHS.dashed, STATUS_GLYPHS['three-quarter'], STATUS_GLYPHS.ring];

/**
 * The shape of a status from traits, never from names: the first archive status is a check, further archive statuses
 * a cross, the others follow the config order along the ladder half, empty, dashed, three-quarter, ring; an unknown status is empty.
 */
// ponytail: custom workflows get unambiguous but arbitrary shapes, and the fifth status on repeats the ring.
// Upgrade path: a `glyph` config field per status (sibling of beans-q9j0).
export function statusGlyph(name: string, statuses: readonly { name: string; archive: boolean }[]): LucideIcon {
  const own = statuses.find((s) => s.name === name);
  if (own?.archive) return name === statuses.find((s) => s.archive)?.name ? STATUS_GLYPHS.check : STATUS_GLYPHS.cross;
  const rung = statuses.filter((s) => !s.archive).findIndex((s) => s.name === name);
  return rung < 0 ? STATUS_GLYPHS.empty : LADDER[Math.min(rung, LADDER.length - 1)];
}

// Default glyph per built-in type; a type the configuration adds, or a name this table lacks, gets the fallback.
const TYPE_GLYPHS: Record<string, LucideIcon> = { milestone: Flag, epic: Layers, feature: Box, task: ClipboardList, bug: Bug };

/** The glyph of a type: the default of a built-in type, else a neutral shape. */
export const typeGlyph = (name: string): LucideIcon => TYPE_GLYPHS[name] ?? Shapes;

// Priorities show the symbol of the workflow configuration. The built-in arrows ↓ (low) and → (deferred) are drawn as lucide icons of one
// weight, so they read as a pair; deferred ends its arrow on a line, where → read as a sideways step (beans-5o7n). A custom symbol stays as written.
const PRIORITY_GLYPHS: Record<string, LucideIcon> = { '↓': ArrowDown, '→': ArrowDownToLine };

/** The icon for a configured priority symbol that has one, else undefined: the priority then shows the symbol as text. */
export const priorityGlyph = (symbol: string): LucideIcon | undefined => PRIORITY_GLYPHS[symbol];
