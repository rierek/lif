import { test as base } from '@playwright/test';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BacklogPage } from './pages/backlog-page';
import { BoardPage } from './pages/board-page';

const PROJECT_ROOT = join(import.meta.dirname, '../..');
const BASE_PORT = 22900;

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
    throw new Error('LIF_BINARY and LIF_SERVE_BINARY must be set — e2e/global-setup.ts sets them');
  }
  return { lif, lifServe };
}

/**
 * Stop a test server and delete its project directory. Windows refuses to
 * delete open files and a running process's working directory, so there we
 * wait for the exit (capped, so teardown cannot hang) and retry the removal
 * briefly. Elsewhere the directory can go at once, which saves the up to 5 s
 * lif serve takes to shut down after SIGTERM.
 */
async function stopServerAndRemove(server: ChildProcess, projectDir: string): Promise<void> {
  if (process.platform !== 'win32') {
    server.kill();
    rmSync(projectDir, { recursive: true, force: true });
    return;
  }
  const exited = new Promise<void>((resolve) => {
    if (server.exitCode !== null || server.signalCode !== null) resolve();
    else server.once('exit', () => resolve());
  });
  server.kill();
  await Promise.race([exited, new Promise<void>((resolve) => setTimeout(resolve, 5_000))]);
  rmSync(projectDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/**
 * Environment for a spawned lif or lif-serve whose home directory is `home`,
 * so tests never read or write the developer's ~/.lif (global tasks and hooks,
 * the hook allow-list, worktrees). os.UserHomeDir reads HOME on Unix and
 * USERPROFILE on Windows, so set both.
 */
function lifEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { ...process.env, ...extra, HOME: home, USERPROFILE: home };
}

/**
 * Create an items template directory via `lif init`.
 * Called once per worker. Each test gets a fresh git repo but copies the
 * pre-initialized .lif directory to avoid the expensive CLI invocation.
 */
function createLifTemplate(lifBin: string, home: string): string {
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
    timeout: 10_000,
    env: lifEnv(home)
  });
  return templateDir;
}

/**
 * Wait for a server to start accepting TCP connections, then verify HTTP.
 * Uses TCP connect first (faster than full HTTP fetch for early polls).
 */
async function waitForServer(port: number, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  // First, wait for TCP port to open (much faster than HTTP fetch)
  while (Date.now() - start < timeoutMs) {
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
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://localhost:${port}/`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Server on port ${port} did not start within ${timeoutMs}ms`);
}

/** True when LIF_E2E_FILES_ONLY=1: specs that need the agent hub skip themselves. */
export const filesOnly = process.env.LIF_E2E_FILES_ONLY === '1';

/**
 * Sets agent.enabled in the .lif.yml of a test project. `lif init` leaves the
 * agent hub off and these specs need it, so it is turned on unless the test
 * runs against a files-only server: no workspaces, agents or terminal.
 * LIF_E2E_FILES_ONLY=1 does that for every test.
 */
function setAgentHub(configPath: string, forceOff = false): void {
  const agentEnabled = /(agent:\n(?:\s+#.*\n)*\s+enabled: )(?:true|false)/;
  const yml = readFileSync(configPath, 'utf-8');
  if (!agentEnabled.test(yml)) throw new Error('agent.enabled not found in .lif.yml');
  writeFileSync(configPath, yml.replace(agentEnabled, `$1${!filesOnly && !forceOff}`));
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
    private home: string
  ) {}

  run(args: string[]): string {
    return execFileSync(this.binaryPath, ['--lif-path', this.lifPath, ...args], {
      cwd: this.projectDir,
      encoding: 'utf-8',
      timeout: 10_000,
      env: lifEnv(this.home)
    });
  }

  create(title: string, opts: { type?: string; status?: string; priority?: string } = {}): string {
    const args = ['create', '--json', title, '-t', opts.type ?? 'task'];
    if (opts.status) args.push('-s', opts.status);
    if (opts.priority) args.push('-p', opts.priority);
    const output = this.run(args);
    const json = JSON.parse(output);
    return json.id as string;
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

  /** Get all worktree paths from the running server. */
  async getWorktrees(): Promise<{ id: string; path: string; branch: string }[]> {
    const data = await this.graphql<{ worktrees: { id: string; path: string; branch: string }[] }>(
      '{ worktrees { id path branch } }'
    );
    return data.worktrees;
  }

  /** Create a file in a worktree directory to simulate uncommitted changes. */
  createFileInWorktree(worktreePath: string, filename: string, content: string): void {
    writeFileSync(join(worktreePath, filename), content);
  }

  /** Create a commit in a worktree directory to simulate unmerged commits. */
  commitInWorktree(worktreePath: string, filename: string, content: string): void {
    writeFileSync(join(worktreePath, filename), content);
    execFileSync('git', ['add', filename], { cwd: worktreePath, timeout: 10_000 });
    execFileSync('git', ['commit', '-m', 'test commit'], {
      cwd: worktreePath,
      timeout: 10_000,
      env: GIT_ENV
    });
  }
}

type Fixtures = {
  lifHome: string;
  lif: LifCLI;
  lifWithRun: LifCLI;
  backlogPage: BacklogPage;
  boardPage: BoardPage;
};

type Options = {
  lifFilesOnly: boolean;
  /** YAML appended to .lif.yml before lif-serve starts, e.g. `test.use({ lifConfigExtra: 'display:\n  theme: frappe\n' })`. */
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
      const home = mkdtempSync(join(tmpdir(), 'lif-e2e-home-'));
      const templateDir = createLifTemplate(lifBin, home);
      await use(templateDir);
      rmSync(templateDir, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
    { scope: 'worker' }
  ],

  lifConfigExtra: ['', { option: true }],

  /** Start this test's server in files-only mode, whatever LIF_E2E_FILES_ONLY says. */
  lifFilesOnly: [false, { option: true }],

  // Per-test home directory for every spawned lif and lif-serve (see lifEnv).
  // Torn down after the fixtures that use it, so after their servers stop.
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring form
  lifHome: async ({}, use) => {
    const home = mkdtempSync(join(tmpdir(), 'lif-e2e-home-'));
    await use(home);
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  },

  lif: async ({ page, lifTemplate, lifConfigExtra, lifFilesOnly, lifHome }, use, testInfo) => {
    const { lif: lifBin, lifServe } = getBinaries();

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
    setAgentHub(join(projectDir, '.lif.yml'), lifFilesOnly);
    if (lifConfigExtra) appendFileSync(join(projectDir, '.lif.yml'), `\n${lifConfigExtra}`);

    const lifPath = join(projectDir, '.lif');

    // Pick a unique port based on worker + test index
    const port = BASE_PORT + testInfo.workerIndex * 100 + testInfo.parallelIndex;

    // Start lif-serve
    const server: ChildProcess = spawn(lifServe, ['--port', String(port), '--lif-path', lifPath], {
      cwd: projectDir,
      env: lifEnv(lifHome, { GIN_MODE: 'release' }),
      stdio: 'pipe'
    });

    try {
      await waitForServer(port);

      // Set the base URL for this test's page
      await page.goto(`http://localhost:${port}/`);
      // Navigate away so tests start fresh with goto()
      await page.goto('about:blank');

      const cli = new LifCLI(lifPath, projectDir, lifBin, `http://localhost:${port}`, lifHome);
      await use(cli);
    } finally {
      await stopServerAndRemove(server, projectDir);
    }
  },

  lifWithRun: async ({ page, lifTemplate, lifHome }, use, testInfo) => {
    const { lif: lifBin, lifServe } = getBinaries();

    const projectDir = mkdtempSync(join(tmpdir(), 'lif-e2e-'));
    execFileSync('git', ['init', '-b', 'main'], { cwd: projectDir, timeout: 10_000 });
    execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], {
      cwd: projectDir,
      timeout: 10_000,
      env: GIT_ENV
    });
    cpSync(join(lifTemplate, '.lif'), join(projectDir, '.lif'), { recursive: true });
    cpSync(join(lifTemplate, '.lif.yml'), join(projectDir, '.lif.yml'));

    // Add a run command to the config — a long-running process we can stop
    const configPath = join(projectDir, '.lif.yml');
    const config = readFileSync(configPath, 'utf-8');
    writeFileSync(configPath, config.replace(/run: ""/g, 'run: "sleep 300"'));
    setAgentHub(configPath);

    const lifPath = join(projectDir, '.lif');
    const port = BASE_PORT + testInfo.workerIndex * 100 + testInfo.parallelIndex;

    const server: ChildProcess = spawn(lifServe, ['--port', String(port), '--lif-path', lifPath], {
      cwd: projectDir,
      env: lifEnv(lifHome, { GIN_MODE: 'release' }),
      stdio: 'pipe'
    });

    try {
      await waitForServer(port);
      await page.goto(`http://localhost:${port}/`);
      await page.goto('about:blank');

      const cli = new LifCLI(lifPath, projectDir, lifBin, `http://localhost:${port}`, lifHome);
      await use(cli);
    } finally {
      await stopServerAndRemove(server, projectDir);
    }
  },

  backlogPage: async ({ page, lif }, use) => {
    const backlog = new BacklogPage(page, lif.baseURL);
    await use(backlog);
  },

  boardPage: async ({ page, lif }, use) => {
    const board = new BoardPage(page, lif.baseURL);
    await use(board);
  }
});

export { expect } from '@playwright/test';
