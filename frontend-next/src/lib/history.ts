import type { RouterHistory } from '@tanstack/react-router';

/** Parent paths of `path`, outermost first: `/items/x/details` has `/items` and `/items/x`. */
export function ancestorPaths(path: string): string[] {
  const parts = path.split('/').filter(Boolean);
  return parts.slice(0, -1).map((_, i) => `/${parts.slice(0, i + 1).join('/')}`);
}

/** The path inside the app: the history holds real browser paths, which start with the base path. */
function appPath(history: RouterHistory, basepath: string): { prefix: string; path: string } {
  const prefix = basepath === '/' ? '' : basepath;
  return { prefix, path: history.location.pathname.slice(prefix.length) || '/' };
}

/**
 * A deep link opens as the first entry of the history, so system Back would leave the app. Put the parents
 * below it (`/items` under `/items/x`): Back then shows the list. Call once before the router mounts.
 */
export function ensureParentsBelow(history: RouterHistory, basepath: string): void {
  const { prefix, path } = appPath(history, basepath);
  const parents = ancestorPaths(path);
  if (parents.length === 0 || history.location.state.__TSR_index > 0) return;
  const { href } = history.location;
  // The browser history merges actions queued in one tick into the last one; flush each to keep them apart.
  history.replace(prefix + parents[0]);
  history.flush();
  for (const path of [...parents.slice(1).map((p) => prefix + p), href]) {
    history.push(path);
    history.flush();
  }
}

/** Close a detail by stepping back to the list, so the history does not grow. */
export function closeDetail(history: RouterHistory, basepath: string): void {
  const { prefix, path } = appPath(history, basepath);
  const parents = ancestorPaths(path);
  if (parents.length === 0) return;
  if (history.location.state.__TSR_index >= parents.length) history.go(-parents.length);
  else history.replace(prefix + parents[0]);
}
