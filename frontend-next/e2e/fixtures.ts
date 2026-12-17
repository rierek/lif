import { test as base } from '@playwright/test';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A port the OS just gave out: two runs in two worktrees do not agree on a range. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@test',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@test',
  // A global core.hooksPath must not veto fixture commits.
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.hooksPath',
  GIT_CONFIG_VALUE_0: '/dev/null'
};

function getBinaries() {
  const lif = process.env.LIF_BINARY;
  const lifServe = process.env.LIF_SERVE_BINARY;
  if (!lif || !lifServe) {
    throw new Error('LIF_BINARY and LIF_SERVE_BINARY must be set — run tests via e2e/run.sh');
  }
  // The build of frontend-next served with --ui-dir (a Vite build, not the embedded one).
  const uiDir = process.env.LIF_UI_DIR;
  if (!uiDir) throw new Error('LIF_UI_DIR must be set — run tests via e2e/run.sh');
  return { lif, lifServe, uiDir };
}

/**
 * Create an items template directory via `lif init`.
 * Called once per worker. Each test gets a fresh git repo but copies the
 * pre-initialized .lif directory to avoid the expensive CLI invocation.
 */
function createLifTemplate(lifBin: string): string {
  const templateDir = mkdtempSync(join(tmpdir(), 'lif-e2e-template-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: templateDir, timeout: 10_000 });
  execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], {
    cwd: templateDir,
    timeout: 10_000,
    env: GIT_ENV
  });
  execFileSync(lifBin, ['init'], {
    cwd: templateDir,
    encoding: 'utf-8',
    timeout: 10_000
  });
  return templateDir;
}

/**
 * Wait for a server to start accepting TCP connections, then verify HTTP.
 * Uses TCP connect first (faster than full HTTP fetch for early polls).
 */
async function waitForServer(port: number, server: ChildProcess, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  const alive = () => server.exitCode === null && server.signalCode === null;
  // First, wait for TCP port to open (much faster than HTTP fetch)
  while (alive() && Date.now() - start < timeoutMs) {
    const connected = await new Promise<boolean>((resolve) => {
      const socket = connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (connected) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  // Then verify HTTP is actually ready
  while (alive() && Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://localhost:${port}/`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Server on port ${port} did not start (${alive() ? `after ${timeoutMs}ms` : 'it exited'})`);
}

/**
 * Helper to run lif CLI commands against a specific lif path.
 */
class LifCLI {
  constructor(
    readonly lifPath: string,
    readonly projectDir: string,
    private binaryPath: string,
    readonly baseURL: string,
    private readonly server: { stop(): Promise<void>; start(): Promise<void> }
  ) {}

  /** Stops lif-serve and waits until it has exited. The store files stay. */
  stopServer(): Promise<void> {
    return this.server.stop();
  }

  /** Starts lif-serve again on the same port. */
  startServer(): Promise<void> {
    return this.server.start();
  }

  run(args: string[]): string {
    return execFileSync(this.binaryPath, ['--lif-path', this.lifPath, ...args], {
      cwd: this.projectDir,
      encoding: 'utf-8',
      timeout: 10_000
    });
  }

  /** Creates an item and waits until the server (file watcher) serves it: `item(id)` returns the new state. */
  async create(
    title: string,
    opts: { type?: string; status?: string; priority?: string; tags?: string[]; parent?: string; blockedBy?: string } = {}
  ): Promise<string> {
    const args = ['create', '--json', title, '-t', opts.type ?? 'task'];
    if (opts.status) args.push('-s', opts.status);
    if (opts.priority) args.push('-p', opts.priority);
    for (const tag of opts.tags ?? []) args.push('--tag', tag);
    if (opts.parent) args.push('--parent', opts.parent);
    if (opts.blockedBy) args.push('--blocked-by', opts.blockedBy);
    const output = this.run(args);
    const json = JSON.parse(output);
    const id = json.id as string;
    await this.waitServed(id, title);
    return id;
  }

  async waitServed(id: string, title: string): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const data = await this.graphql<{ item: { title: string } | null }>(`{ item(id: "${id}") { title } }`);
      if (data?.item?.title === title) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`item ${id} not served with title ${title}`);
  }

  /**
   * Writes `count` item files straight into the store, as an editor or a git checkout would, and returns their ids.
   * The server's file watcher picks them up; `waitCount` waits for that.
   */
  writeItems(count: number, from = 0, body = ''): string[] {
    const prefix = /^\s*prefix:\s*(\S+)/m.exec(readFileSync(join(this.projectDir, '.lif.yml'), 'utf-8'))![1];
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const ids: string[] = [];
    for (let n = from; n < from + count; n++) {
      const id = `${prefix}n${String(n).padStart(5, '0')}`;
      const title = `Item ${n}`;
      writeFileSync(
        join(this.lifPath, `${id}--item-${n}.md`),
        `---\n# ${id}\ntitle: ${title}\nstatus: todo\ntype: task\ncreated_at: ${now}\nupdated_at: ${now}\n---\n\n${body}\n`
      );
      ids.push(id);
    }
    return ids;
  }

  /** Waits until the server serves exactly `count` items. */
  async waitCount(count: number): Promise<void> {
    let seen = -1;
    for (let i = 0; i < 400; i++) {
      seen = (await this.graphql<{ items: { id: string }[] }>('{ items { id } }'))?.items.length ?? -1;
      if (seen === count) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`server serves ${seen} items, want ${count}`);
  }

  update(id: string, opts: { status?: string; priority?: string; type?: string }): void {
    const args = ['update', id];
    if (opts.status) args.push('-s', opts.status);
    if (opts.priority) args.push('--priority', opts.priority);
    if (opts.type) args.push('-t', opts.type);
    this.run(args);
  }

  /** Run a GraphQL query against the running lif-serve instance. */
  async graphql<T = unknown>(query: string): Promise<T> {
    const res = await fetch(`${this.baseURL}/api/graphql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    const json = await res.json();
    return json.data as T;
  }
}

type Fixtures = {
  lif: LifCLI;
};

type Options = {
  /** YAML added to .lif.yml before lif-serve starts (it replaces the block of a top-level key that is already there), e.g. `test.use({ lifConfigExtra: 'display:\n  theme: frappe\n' })`. */
  lifConfigExtra: string;
};

type WorkerFixtures = {
  lifTemplate: string;
};

/**
 * Each test gets its own temp directory (copied from a worker-scoped template),
 * lif-serve process, and port. Full isolation — no shared state between tests.
 */
export const test = base.extend<Fixtures & Options, WorkerFixtures>({
  // Worker-scoped: run `lif init` once per worker, copy .lif dir for each test.
  // Fresh git repos are created per test (avoids stale git index/worktree state).
  lifTemplate: [
    async ({}, use) => {
      const { lif: lifBin } = getBinaries();
      const templateDir = createLifTemplate(lifBin);
      await use(templateDir);
      rmSync(templateDir, { recursive: true, force: true });
    },
    { scope: 'worker' }
  ],

  lifConfigExtra: ['', { option: true }],

  lif: async ({ page, lifTemplate, lifConfigExtra }, use, testInfo) => {
    const { lif: lifBin, lifServe, uiDir } = getBinaries();

    // Fresh git repo per test (needed for worktree operations)
    const projectDir = mkdtempSync(join(tmpdir(), 'lif-e2e-'));
    execFileSync('git', ['init', '-b', 'main'], { cwd: projectDir, timeout: 10_000 });
    execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], {
      cwd: projectDir,
      timeout: 10_000,
      env: GIT_ENV
    });
    // Copy pre-initialized lif files from template (avoids expensive `lif init` per test)
    cpSync(join(lifTemplate, '.lif'), join(projectDir, '.lif'), { recursive: true });
    cpSync(join(lifTemplate, '.lif.yml'), join(projectDir, '.lif.yml'));
    if (lifConfigExtra) {
      // `lif init` wrote every top-level key already, and YAML refuses a key twice: a key the test sets replaces its block.
      const file = join(projectDir, '.lif.yml');
      let yml = readFileSync(file, 'utf-8');
      for (const key of lifConfigExtra.match(/^[A-Za-z_]\w*(?=:)/gm) ?? []) {
        yml = yml.replace(new RegExp(`^${key}:[^\\n]*\\n(?:[ \\t][^\\n]*\\n|\\n)*`, 'm'), '');
      }
      writeFileSync(file, `${yml}\n${lifConfigExtra}`);
    }

    const lifPath = join(projectDir, '.lif');

    // A free port per run. Another run may take it between the probe and the bind: then lif-serve
    // exits at once and the next attempt picks another port. A restart keeps the port.
    let port = 0;
    let server: ChildProcess | undefined;
    const control = {
      async start() {
        const restart = port !== 0;
        for (let attempt = 1; ; attempt++) {
          if (!restart) port = await freePort();
          server = spawn(lifServe, ['--port', String(port), '--lif-path', lifPath, '--ui-dir', uiDir], {
            cwd: projectDir,
            env: { ...process.env, GIN_MODE: 'release' },
            stdio: 'pipe'
          });
          try {
            await waitForServer(port, server);
            return;
          } catch (err) {
            server.kill();
            if (restart || attempt === 3) throw err;
          }
        }
      },
      async stop() {
        const old = server;
        if (!old || old.exitCode !== null) return;
        const exited = new Promise((resolve) => old.once('exit', resolve));
        old.kill();
        await exited;
      }
    };

    try {
      await control.start();

      // Set the base URL for this test's page
      await page.goto(`http://localhost:${port}/`);
      // Navigate away so tests start fresh with goto()
      await page.goto('about:blank');

      const cli = new LifCLI(lifPath, projectDir, lifBin, `http://localhost:${port}`, control);
      await use(cli);
    } finally {
      server?.kill();
      rmSync(projectDir, { recursive: true, force: true });
    }
  }
});

export { expect } from '@playwright/test';
