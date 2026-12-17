// Generates a lif store of N items for the render-time guard (scripts/perf-guard.mjs).
// Usage: node scripts/gen-store.mjs <dir> <lif-binary> [N=2100]
// The shape is fixed and the content is seeded, so two runs build the same store:
//   milestone (7) > epic (6 each) > feature (7 each) > task (the rest, spread evenly),
//   plus about one task in ten blocked by one or two earlier tasks, one to three tags
//   per item, mixed statuses and priorities, and bodies from 80 to 2,500 characters.
// `buildItems` and `buildBurst` (new tasks under existing features) are pure (tested); `writeStore` writes the files and runs `lif init` and `lif check`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MILESTONES = 7;
const EPICS = 6;
const FEATURES = 7;
export const MIN_ITEMS = MILESTONES + MILESTONES * EPICS + MILESTONES * EPICS * FEATURES;
const PREFIX = 'perf-';
const TAGS = ['web-ui', 'api', 'cli', 'docs', 'perf', 'a11y', 'infra', 'search', 'editor', 'graph', 'sync', 'tui'];
const STATUSES = ['todo', 'todo', 'todo', 'in-progress', 'draft', 'completed', 'completed'];
const PRIORITIES = ['normal', 'normal', 'normal', 'normal', 'high', 'low', 'critical', 'deferred'];
const WORDS = (
  'the server reads each file once and keeps the parsed item in memory until the watcher reports a change ' +
  'then it sends only the changed item to every open page which merges it into its map and repaints the row ' +
  'a long list must not block the main thread so rows outside the window are never created and filters run ' +
  'on the map not on the document tree'
).split(' ');

// mulberry32: a small seeded generator, enough for a fixed store.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function idStream(start = 0) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let n = start;
  return () => {
    let s = '';
    for (let i = 0, k = n++; i < 4; i++, k = Math.floor(k / alphabet.length)) s = alphabet[k % alphabet.length] + s;
    return PREFIX + s;
  };
}

/** Items in file order: parents before children, blockers before the items they block. */
export function buildItems(n = 2100, seed = 1) {
  if (n < MIN_ITEMS) throw new Error(`N must be at least ${MIN_ITEMS} (the container levels alone)`);
  const rand = rng(seed);
  const nextId = idStream();
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const body = (min, max) => {
    const length = min + Math.floor(rand() * (max - min));
    let text = '';
    let sentence = 0;
    while (text.length < length) {
      const words = Array.from({ length: 6 + Math.floor(rand() * 10) }, () => pick(WORDS)).join(' ');
      text += `${words}.${++sentence % 4 === 0 ? '\n\n' : ' '}`;
    }
    return text.trim().slice(0, length);
  };
  const items = [];
  const add = (type, title, parent, bodyRange) => {
    const item = {
      id: nextId(),
      type,
      title,
      parent,
      status: pick(STATUSES),
      priority: pick(PRIORITIES),
      tags: [...new Set(Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(TAGS)))],
      blockedBy: [],
      body: body(...bodyRange)
    };
    items.push(item);
    return item;
  };

  const tasks = n - MIN_ITEMS;
  const featureCount = MILESTONES * EPICS * FEATURES;
  const perFeature = Math.floor(tasks / featureCount);
  const extra = tasks % featureCount;
  let featureNo = 0;
  const leaves = [];
  for (let m = 0; m < MILESTONES; m++) {
    const milestone = add('milestone', `Milestone ${m}`, null, [600, 2500]);
    for (let e = 0; e < EPICS; e++) {
      const epic = add('epic', `Epic ${m}.${e}`, milestone.id, [300, 1500]);
      for (let f = 0; f < FEATURES; f++) {
        const feature = add('feature', `Feature ${m}.${e}.${f}`, epic.id, [200, 900]);
        const count = perFeature + (featureNo++ < extra ? 1 : 0);
        for (let t = 0; t < count; t++) {
          const task = add('task', `Task ${m}.${e}.${f}.${t}`, feature.id, [80, 1200]);
          // Blockers come from tasks already made: no cycle is possible.
          if (leaves.length && rand() < 0.1) {
            const blockers = new Set();
            for (let b = 1 + Math.floor(rand() * 2); b > 0; b--) blockers.add(pick(leaves).id);
            task.blockedBy = [...blockers];
          }
          leaves.push(task);
        }
      }
    }
  }
  return items;
}

/** `count` new tasks for a store of `items`: each under an existing feature, with a title and an ID no item has yet. */
export function buildBurst(items, count) {
  const features = items.filter((i) => i.type === 'feature');
  const nextId = idStream(items.length);
  return Array.from({ length: count }, (_, i) => ({
    id: nextId(),
    type: 'task',
    title: `Burst task ${i}`,
    parent: features[i % features.length].id,
    status: 'todo',
    priority: 'normal',
    tags: ['perf'],
    blockedBy: [],
    body: 'A task that arrives with the rest of its burst in one watcher batch.'
  }));
}

const slug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function itemFile(item) {
  const list = (key, values) => (values.length ? `${key}:\n${values.map((v) => `    - ${v}`).join('\n')}\n` : '');
  const at = '2026-12-15T21:00:00Z';
  const front =
    `---\n# ${item.id}\ntitle: ${item.title}\nstatus: ${item.status}\ntype: ${item.type}\npriority: ${item.priority}\n` +
    list('tags', item.tags) +
    `created_at: ${at}\nupdated_at: ${at}\n` +
    (item.parent ? `parent: ${item.parent}\n` : '') +
    list('blocked_by', item.blockedBy) +
    '---\n\n';
  return { name: `${item.id}--${slug(item.title)}.md`, text: `${front}${item.body}\n` };
}

export function writeStore(dir, lif, n = 2100) {
  const items = buildItems(n);
  mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'init');
  execFileSync(lif, ['init'], { cwd: dir, stdio: 'ignore' });
  // The generated IDs carry the prefix "perf-": the config has to say so (lif check).
  const config = join(dir, '.lif.yml');
  writeFileSync(config, readFileSync(config, 'utf8').replace(/^(\s*prefix:).*$/m, `$1 ${PREFIX}`));
  for (const item of items) {
    const { name, text } = itemFile(item);
    writeFileSync(join(dir, '.lif', name), text);
  }
  execFileSync(lif, ['--lif-path', join(dir, '.lif'), 'check'], { cwd: dir, stdio: 'pipe' });
  return items.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, lif, n] = process.argv.slice(2);
  if (!dir || !lif) {
    console.error('usage: node scripts/gen-store.mjs <dir> <lif-binary> [N=2100]');
    process.exit(2);
  }
  console.log(writeStore(dir, lif, n ? Number(n) : 2100));
}
