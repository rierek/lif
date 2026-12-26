import type { ChildProcess } from 'node:child_process';

export function buildBinaries(dir: string): { lif: string; lifServe: string };
export function startServe(
  lifServe: string,
  args: string[],
  opts: { cwd: string; port?: number; timeoutMs?: number; env?: Record<string, string> }
): Promise<{ server: ChildProcess; port: number }>;
/** Page init script (use with `page.addInitScript`): fills `window.__loaf`. */
export function observeLoaf(): void;
