// What size.mjs, perf-guard.mjs and e2e/fixtures.ts share: the Go build of the two binaries,
// the start of lif-serve on a port it picks itself, and the long-animation-frame observer.
// CLI (for e2e/run.sh): node scripts/harness.mjs build <dir>   builds <dir>/lif and <dir>/lif-serve.
import { execFileSync, spawn } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');

/** `go`, run through mise on a dev machine (mise pins it there); CI has Go on the PATH from mise-action. */
function goCommand() {
  try {
    execFileSync('mise', ['--version'], { stdio: 'ignore' });
    return ['mise', 'exec', '--', 'go'];
  } catch {
    return ['go'];
  }
}

/** Builds `lif` and `lif-serve` into `dir`. */
export function buildBinaries(dir) {
  const [go, ...pre] = goCommand();
  const out = {};
  for (const name of ['lif', 'lif-serve']) {
    out[name] = join(dir, name);
    execFileSync(go, [...pre, 'build', '-o', out[name], `./cmd/${name}`], { cwd: root, stdio: 'inherit' });
  }
  return { lif: out.lif, lifServe: out['lif-serve'] };
}

/**
 * Starts lif-serve on a port it picks itself (`--port 0`, or `opts.port` to reuse one) and returns the
 * port from its own "Listening on" line. A port probed beforehand and closed again can reach two
 * processes at once. It fails with the server's own output (stdout and stderr) when the server exits,
 * stays silent for `timeoutMs` or answers no request.
 * @param {string} lifServe
 * @param {string[]} args
 * @param {{ cwd: string, port?: number, timeoutMs?: number, env?: Record<string, string> }} opts
 */
export async function startServe(lifServe, args, opts) {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const server = spawn(lifServe, ['--port', String(opts.port ?? 0), ...args], {
    cwd: opts.cwd,
    env: { ...process.env, GIN_MODE: 'release', ...opts.env },
    stdio: 'pipe'
  });
  let out = '';
  const collect = (chunk) => {
    out += chunk;
  };
  server.stdout.on('data', collect);
  server.stderr.on('data', collect);
  try {
    const port = await new Promise((resolvePort, reject) => {
      const fail = (why) => reject(new Error(`lif-serve ${why}\n${out}`));
      const timer = setTimeout(() => fail(`did not listen within ${timeoutMs} ms`), timeoutMs);
      server.once('exit', (code) => {
        clearTimeout(timer);
        fail(`exited with ${code}`);
      });
      server.stdout.on('data', () => {
        const m = /Listening on 127\.0\.0\.1:(\d+)/.exec(out);
        if (m) {
          clearTimeout(timer);
          resolvePort(Number(m[1]));
        }
      });
    });
    // From here on the output is not kept; a pipe nobody reads would block the server once its buffer is full.
    server.stdout.off('data', collect);
    server.stderr.off('data', collect);
    server.stderr.resume();
    // The line comes before the first request is served: ask until the server answers.
    const deadline = Date.now() + 10_000;
    for (;;) {
      try {
        // A server that asks for a token answers 401, which is an answer too.
        const { ok, status } = await fetch(`http://127.0.0.1:${port}/`);
        if (ok || status === 401) return { server, port };
      } catch {
        // not accepting yet
      }
      if (Date.now() > deadline) throw new Error(`lif-serve on port ${port} answers no request within 10 s\n${out}`);
      await new Promise((r) => setTimeout(r, 25));
    }
  } catch (err) {
    server.kill();
    throw err;
  }
}

/**
 * Page init script: `window.__loaf` collects the long animation frames (start, duration).
 * Runs in the page, so it uses nothing from this module.
 */
export function observeLoaf() {
  window.__loaf = [];
  new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__loaf.push({ start: e.startTime, duration: e.duration }))).observe({
    type: 'long-animation-frame',
    buffered: true
  });
}

if (process.argv[2] === 'build' && process.argv[3]) buildBinaries(resolve(process.argv[3]));
