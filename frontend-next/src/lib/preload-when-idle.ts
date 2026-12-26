/** Well after the first load, so that it neither counts into it nor slows it. */
const AFTER_MS = 3000;

/** Runs `preload` once the page is idle, a while after the first load; the return value takes the wait back. */
export function preloadWhenIdle(preload: () => void): () => void {
  const timer = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(preload), AFTER_MS);
  return () => clearTimeout(timer);
}
