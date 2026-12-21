/** The width of a docked sheet: the side column of one item, 28rem. */
const SHEET_REM = 28;
/** The width of a spine and the gap between the parts of a docked stack. */
const SPINE_REM = 2.875;
const GAP_REM = 0.5;
// ponytail: a stack deeper than this shows its newest spines only; the older steps stay in the URL and come back with Back or a close.
const MAX_SPINES = 6;

/** How a docked stack of `count` steps lays out: steps before `from` are not shown, those from `from` to before `full` are spines, the rest are full sheets. */
export function layoutSteps(count: number, sheets: number): { from: number; full: number } {
  const full = Math.max(0, count - sheets);
  return { from: Math.max(0, full - MAX_SPINES), full };
}

/** The width of the side column for `count` steps with room for `sheets` full sheets, a CSS length; one sheet wide while nothing is open. */
export function stackWidth(count: number, sheets: number): string {
  const { from, full } = layoutSteps(count, sheets);
  const spines = full - from;
  const shown = Math.max(1, count - full);
  return `${shown * SHEET_REM + spines * SPINE_REM + (shown + spines - 1) * GAP_REM}rem`;
}
