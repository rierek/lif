// The on-screen keyboard shrinks the visual viewport, not the layout one (iOS Safari, Chrome on Android): `dvh` and `fixed` do not
// follow it. While it is up, `--keyboard-inset` on <html> is the height it covers at the foot of the window; the drawer and the
// dialog keep their content above it. The drawer and the dialog load this module.

/** A smaller change of the visible height is a browser bar, not a keyboard. */
const KEYBOARD_MIN_PX = 120;
/**
 * iOS draws its accessory bar (arrows, Done) above the keyboard but inside the visual viewport, and no API reports its height.
 * Measured on an iPhone 14 Pro, iOS 27.2 (spike beans-jiix).
 */
const ACCESSORY_PX = typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none') ? 56 : 0;

let last = 0;

function follow(event?: Event) {
  const viewport = window.visualViewport!;
  const covered = window.innerHeight - viewport.height;
  // A pinch zoom shrinks the visual viewport as well.
  const inset = viewport.scale === 1 && covered > KEYBOARD_MIN_PX ? Math.round(covered - viewport.offsetTop) + ACCESSORY_PX : 0;
  if (inset === last) return;
  last = inset;
  const root = document.documentElement;
  if (!inset) return void root.style.removeProperty('--keyboard-inset');
  root.style.setProperty('--keyboard-inset', `${inset}px`);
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
