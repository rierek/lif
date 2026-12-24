/** How long a write waits for the server before it is given up. */
export const WRITE_TIMEOUT_MS = 30_000;

/** `base` for a write: the request ends after `WRITE_TIMEOUT_MS`, the answer included, as a `TimeoutError`. A timer, so a test can move the clock. */
export const timedFetch =
  (base: typeof fetch): typeof fetch =>
  (input, init) => {
    const abort = new AbortController();
    setTimeout(() => abort.abort(new DOMException('no answer in time', 'TimeoutError')), WRITE_TIMEOUT_MS);
    // urql puts its own signal here, to cancel a torn down operation; a write is never torn down.
    return base(input, { ...init, signal: abort.signal });
  };
