import { describe as suite, expect, it } from 'vitest';
import { BROKEN_LINK, CONFLICTED_FILE, finding, REDUNDANT } from '@/testing/problems';
import { describe, describeAll, grouped, linkOf, nextKey, plain, summary, unlinkPatch, type Context } from './problems';
import type { Row } from './live-store';

const row = (id: string, fields: Partial<Row> = {}) => ({ id, type: 'task', blockedByIds: [], blockingIds: [], ...fields }) as unknown as Row;
const context = (...rows: Row[]): Context => ({
  rows: new Map(rows.map((r) => [r.id, r])),
  takesNoParent: (type) => type === 'milestone',
  allowedParents: () => ['epic', 'milestone']
});
const titled = (id: string, title: string) => ({ id, title });
const one = (fields: Parameters<typeof finding>[0], ctx = context()) => describe(finding(fields), ctx);
const of = { itemIds: ['demo-a'], items: [titled('demo-a', 'Login')] };

suite('the sentence and way out of each rule', () => {
  it('names a missing link target and removes it from the item that holds it', () => {
    const problem = describe(BROKEN_LINK, context());
    expect(plain(problem.sentence)).toBe('“Rate limit” waits for demo-x9, which does not exist.');
    expect(problem.way).toEqual({ kind: 'unlink', link: { owner: 'demo-t1', field: 'blockedBy', waiting: 'demo-t1', blocker: 'demo-x9' } });
    const blocks = one({ rule: 'broken-link', ...of, field: 'blocking', value: 'demo-x9' });
    expect(plain(blocks.sentence)).toBe('“Login” blocks demo-x9, which does not exist.');
    expect(unlinkPatch((blocks.way as { link: Parameters<typeof unlinkPatch>[0] }).link).patch).toEqual({ removeBlocking: ['demo-x9'] });
    const self = one({ rule: 'self-link', ...of, field: 'blocked_by' });
    expect(plain(self.sentence)).toBe('“Login” waits for itself.');
    expect(self.way).toMatchObject({ kind: 'unlink', link: { waiting: 'demo-a', blocker: 'demo-a' } });
  });

  it('offers another parent, or none where the type takes none', () => {
    const fields = { rule: 'broken-link', ...of, field: 'parent', value: 'demo-x9' } as const;
    expect(one(fields, context(row('demo-a'))).way).toEqual({ kind: 'step', step: 'parent', id: 'demo-a' });
    expect(one(fields, context(row('demo-a', { type: 'milestone' }))).way).toEqual({ kind: 'unparent', id: 'demo-a' });
    expect(one({ ...fields, fixable: false }).way).toBeUndefined();
  });

  it('lists the links of a loop that live items declare', () => {
    const problem = one(
      { rule: 'cycle', itemIds: ['demo-a', 'demo-b'], items: [titled('demo-a', 'A'), titled('demo-b', 'B')], via: ['demo-a', 'demo-b'] },
      context(row('demo-a', { blockingIds: ['demo-b'] }), row('demo-b', { blockingIds: ['demo-a'] }))
    );
    expect(plain(problem.sentence)).toBe('These items wait for each other: “A”, “B”.');
    expect(problem.way).toMatchObject({ kind: 'loop', links: [{ owner: 'demo-a', field: 'blocking' }, { owner: 'demo-b', field: 'blocking' }] });
    expect(one({ rule: 'cycle', itemIds: ['demo-a', 'demo-b'] }).way).toBeUndefined();
    const family = { rule: 'cycle', itemIds: ['demo-a', 'demo-b'], items: [titled('demo-a', 'Task'), titled('demo-b', 'Epic')], via: ['demo-a', 'demo-b'] };
    const nested = context(row('demo-a', { parentId: 'demo-b' }), row('demo-b', { blockingIds: ['demo-a'] }));
    expect(plain(one({ ...family, field: 'blocking+parent' }, nested).sentence)).toBe(
      'These items wait for each other: “Task”, “Epic”. “Task” stands under “Epic”, and a parent waits for its children.'
    );
    expect(one({ ...family, field: 'blocking+parent' }, nested).way).toMatchObject({ kind: 'loop', moves: ['demo-a'] });
    const each = one({ ...family, field: 'parent' }, context(row('demo-a', { parentId: 'demo-b' }), row('demo-b', { parentId: 'demo-a' })));
    expect(plain(each.sentence)).toBe('These items are parents of each other: “Task”, “Epic”.');
    expect(each.way).toEqual({ kind: 'loop', links: [], moves: ['demo-a', 'demo-b'] });
  });

  it('writes a link that is not needed on the item whose file declares it', () => {
    const own = describe(REDUNDANT, context(row('demo-d', { blockedByIds: ['demo-b'] }), row('demo-b')));
    expect(plain(own.sentence)).toBe('“Deploy” waits for “Build”. This also holds through “Test”.');
    expect(own.way).toMatchObject({ link: { owner: 'demo-d', field: 'blockedBy' } });
    expect(linkOf(context(row('demo-d'), row('demo-b', { blockingIds: ['demo-d'] })).rows, 'demo-b', 'demo-d')).toMatchObject({ owner: 'demo-b', field: 'blocking' });
    // The waiting item is archived, so not live: the live blocker declares the link.
    expect(linkOf(context(row('demo-b', { blockingIds: ['demo-d'] })).rows, 'demo-b', 'demo-d')).toMatchObject({ owner: 'demo-b', field: 'blocking' });
  });

  it('words values, files and details', () => {
    expect(plain(one({ rule: 'unknown-status', ...of, field: 'status', value: 'foo' }).sentence)).toBe('“Login” has the status “foo”, which this project lacks.');
    expect(one({ rule: 'invalid-tag', ...of, value: 'Foo Bar' }).way).toEqual({ kind: 'tag', id: 'demo-a', tag: 'Foo Bar' });
    const under = one(
      { rule: 'invalid-parent', itemIds: ['demo-a', 'demo-b'], items: [titled('demo-a', 'Login'), titled('demo-b', 'Auth')] },
      context(row('demo-a', { type: 'bug' }), row('demo-b'))
    );
    expect(plain(under.sentence)).toBe('“Login” (bug) cannot stand under “Auth” (task).');
    expect(plain(describe(CONFLICTED_FILE, context()).sentence)).toContain('demo-k2--login.md cannot be read: it holds Git conflict markers from line 4.');
    expect(describe(CONFLICTED_FILE, context()).way).toEqual({ kind: 'copy', what: 'path', text: 'demo-k2--login.md' });
    const known = { rule: 'unreadable-file', ...of, file: 'demo-a--login.md', reason: 'yaml: line 3' } as const;
    expect(plain(one(known).sentence)).toContain('demo-a--login.md cannot be read. Repair it in an editor, then this entry goes by itself.');
    expect(one(known).detail).toBe('yaml: line 3');
    expect(plain(one(known).sentence)).toContain('Changes to it are refused.');
    expect(plain(one({ ...known, worktree: 'wt-1' }).sentence)).not.toContain('refused');
    const missing = one({ rule: 'required-field', ...of, field: 'commit', value: 'completed', warning: true });
    expect(plain(missing.sentence)).toBe('“Login” is completed, but “commit” is missing. Add the key in Edit.');
    expect(missing.way).toEqual({ kind: 'edit', id: 'demo-a' });
    expect(plain(one({ rule: 'required-field', ...of, field: 'commit, summary', value: 'completed' }).sentence)).toContain('“commit” and “summary” are missing. Add the keys in Edit.');
    expect(plain(one({ rule: 'commit-not-found', ...of, field: 'commit', value: 'abc123' }).sentence)).toBe('“Login” names the commit abc123 in “commit”, which this repository does not have.');
    expect(one({ rule: 'commit-unverified', warning: true }).way).toBeUndefined();
    expect(plain(one({ rule: 'parentless', ...of }, context(row('demo-a'))).sentence)).toBe('“Login” has no parent. Allowed: epic, milestone.');
    expect(one({ rule: 'unknown-type', field: 'default_type', text: 'config says x' })).toMatchObject({ group: 'Project settings', way: { kind: 'copy', text: 'config says x' } });
    expect(one({ rule: 'theme', file: '.lif.yml', text: 'unknown theme' }).sentence).toEqual(['.lif.yml: unknown theme']);
  });

  it('shows the server’s words for a rule it does not know', () => {
    const problem = one({ rule: 'rule-of-a-newer-server', ...of, text: 'something new' });
    expect(problem).toMatchObject({ group: 'Other', sentence: ['something new'], way: { kind: 'copy', what: 'text', text: 'something new' } });
  });
});

suite('the page', () => {
  it('splits errors from warnings and keeps the order of the groups', () => {
    const problems = [REDUNDANT, BROKEN_LINK, CONFLICTED_FILE].map((entry) => describe(entry, context()));
    expect(grouped(problems, false).map(({ group }) => group)).toEqual(['Files', 'Links']);
    expect(grouped(problems, true).map(({ group }) => group)).toEqual(['Links that are not needed']);
  });

  it('keys a finding by what it is about, not by its place', () => {
    expect(describe(BROKEN_LINK, context()).key).toBe(describe({ ...BROKEN_LINK, text: 'other words' }, context()).key);
    expect(describe(BROKEN_LINK, context()).key).not.toBe(describe({ ...BROKEN_LINK, value: 'demo-x8' }, context()).key);
  });

  it('numbers the rows of findings about the same thing', () => {
    const keys = describeAll([BROKEN_LINK, BROKEN_LINK, BROKEN_LINK], context()).map((problem) => problem.key);
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).toBe(describe(BROKEN_LINK, context()).key);
  });

  it('counts in the head and finds where the focus goes', () => {
    expect(summary(3, 44)).toBe('3 errors, 44 warnings');
    expect(summary(0, 1)).toBe('No errors, 1 warning');
    expect(summary(0, 0)).toBe('');
    expect(nextKey(['a', 'b', 'c'], new Set(['c']), 'a')).toBe('c');
    expect(nextKey(['a', 'b'], new Set(['a']), 'b')).toBeUndefined();
  });
});
