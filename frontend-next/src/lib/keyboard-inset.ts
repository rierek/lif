// The on-screen keyboard shrinks the visual viewport, not the layout one (iOS Safari, Chrome on Android): `dvh` and `fixed` do not
// follow it. While it is up, `--keyboard-inset` on <html> is the height it covers at the foot of the window, and `--keyboard-pan`
// how far the browser has panned the page up to show the focused field: what a fixed box holds above that is off the screen. The
// drawer, the dialog and the filter sheet keep their content in what is left. Each loads this module.

/** A smaller change of the visible height is a browser bar, not a keyboard. */
const KEYBOARD_MIN_PX = 120;
/**
 * iOS draws its accessory bar (arrows, Done) above the keyboard but inside the visual viewport, and no API reports its height.
 * Measured on an iPhone 14 Pro, iOS 27.2 (spike beans-jiix).
 */
const ACCESSORY_PX = typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none') ? 56 : 0;

/**
 * With less height than this left above the keyboard (a phone held sideways), a sheet gives all of it to one scrolling box:
 * `data-keyboard-short` on <html> (ui/drawer, ui/side-sheet). The accessory bar is then room to scroll past (`--keyboard-bar`),
 * not room taken away.
 */
const SHORT_PX = 360;

let last = '0 0 false';

function follow(event?: Event) {
  const viewport = window.visualViewport!;
  const root = document.documentElement;
  // Not `innerHeight`: iOS Safari takes what it panned off that too, and the pan would count twice.
  const covered = root.clientHeight - viewport.height;
  // A pinch zoom shrinks the visual viewport as well.
  const up = viewport.scale === 1 && covered > KEYBOARD_MIN_PX;
  const inset = up ? Math.round(covered - viewport.offsetTop) + ACCESSORY_PX : 0;
  const pan = up ? Math.round(viewport.offsetTop) : 0;
  const short = up && viewport.height < SHORT_PX;
  if (`${inset} ${pan} ${short}` === last) return;
  last = `${inset} ${pan} ${short}`;
  root.toggleAttribute('data-keyboard-short', short);
  if (!up) {
    root.style.removeProperty('--keyboard-inset');
    root.style.removeProperty('--keyboard-bar');
    return void root.style.removeProperty('--keyboard-pan');
  }
  root.style.setProperty('--keyboard-inset', `${inset}px`);
  root.style.setProperty('--keyboard-bar', `${ACCESSORY_PX}px`);
  root.style.setProperty('--keyboard-pan', `${pan}px`);
  // A pan of the person only moves the edge: the view stays where they put it.
  if (event?.type === 'scroll') return;
  // The box of the text just got lower: the line of the caret, or the field, comes back into it.
  requestAnimationFrame(() => {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !focused.closest('[role="dialog"]')) return;
    const caret = focused.isContentEditable ? document.getSelection()?.anchorNode : focused;
    (caret instanceof Element ? caret : caret?.parentElement)?.scrollIntoView({ block: 'nearest' });
  });
}

if (typeof window !== 'undefined' && window.visualViewport) {
  window.visualViewport.addEventListener('resize', follow);
  window.visualViewport.addEventListener('scroll', follow);
  follow();
}
