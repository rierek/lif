// lif-serve injects <base href> into index.html per request (internal/web/embed.go),
// so document.baseURI is the app root: `/` at the origin root, `/lif/` behind a
// proxy that mounts the UI under `/lif` and strips the prefix. Nothing here is
// written root-absolute (`pnpm lint` enforces it).

/** The router base path: `/` or `/lif`, no trailing slash. */
export const basepath = new URL(document.baseURI).pathname.replace(/\/$/, '') || '/';

/** The URL of a path of the server under the app root. */
export function apiUrl(path: string): string {
  return new URL(path.replace(/^\//, ''), document.baseURI).href;
}

/** The WebSocket URL of a path of the server under the app root. */
export function wsUrl(path: string): string {
  const url = new URL(path.replace(/^\//, ''), document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}
