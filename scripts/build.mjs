// Builds lif and lif-serve with the version stamp `lif version` shows.
// Node rather than sh: on Windows mise runs inline task scripts with cmd.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

// Output of a git command, or '' if it fails (e.g. outside a repository)
function git(...args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch {
    return '';
  }
}

const gitDir = git('rev-parse', '--git-dir');
const gitCommonDir = git('rev-parse', '--git-common-dir');
const treeRoot = git('rev-parse', '--show-toplevel');
const treeKind = treeRoot ? (gitDir === gitCommonDir ? 'main' : 'worktree') : '';

const pkg = 'github.com/rierek/lif/internal/version';
const ldflags = [
  `-X ${pkg}.Version=${git('describe', '--tags', '--always', '--dirty') || 'dev'}`,
  `-X ${pkg}.Commit=${git('rev-parse', '--short', 'HEAD') || 'unknown'}`,
  // Same format as `date -u +%Y-%m-%dT%H:%M:%SZ`
  `-X ${pkg}.Date=${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}`,
  `-X ${pkg}.Tree=${treeRoot}`,
  `-X ${pkg}.TreeKind=${treeKind}`
].join(' ');

const exe = process.platform === 'win32' ? '.exe' : '';
for (const name of ['lif', 'lif-serve']) {
  execFileSync('go', ['build', '-ldflags', ldflags, '-o', name + exe, `./cmd/${name}`], {
    cwd: root,
    stdio: 'inherit'
  });
}
