// A finger jitters as it taps. Base UI's drawer cancels every move of a touch on its panel to claim the swipe, and iOS Safari then
// sends no click. Until the finger has moved this far, the drawer (`data-tap-slop`, ui/drawer) does not see the move.
const SLOP_PX = 10;

let from: { x: number; y: number } | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      const marked = event.touches.length === 1 && event.target instanceof Element && event.target.closest('[data-tap-slop]');
      from = touch && marked ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { capture: true, passive: true },
  );
  // On the window: Base UI listens on the document, in the capture phase too.
  window.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0];
      if (!from || !touch) return;
      if (Math.hypot(touch.clientX - from.x, touch.clientY - from.y) < SLOP_PX) event.stopPropagation();
      else from = null;
    },
    { capture: true, passive: true },
  );
}
