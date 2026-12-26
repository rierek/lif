import { describe, expect, it } from 'vitest';
import { refusalText, loopOf, duplicateOf, refusedField, withoutAdvice } from './refusal';

describe('refusalText', () => {
  it('names the allowed prefixes', () => {
    expect(refusalText('prefix "nope-" is not configured: list it in lif.extra_prefixes (allowed: ["demo-" "acme-"])')).toBe('Not an allowed prefix. Allowed: demo-, acme-');
  });

  it('says a loop with the list to take the link out of', () => {
    expect(refusalText('adding blocked-by relationship would create cycle: [d-1 d-2 d-1]')).toBe('This link would make a loop: d-1, d-2. Remove it from Blocked by.');
    expect(refusalText('adding blocking relationship would create cycle: [d-1 d-2 d-1]')).toBe('This link would make a loop: d-1, d-2. Remove it from Blocking.');
    expect(refusalText('would create cycle: new item both blocks and is blocked by d-1')).toBe('This link would make a loop: d-1. Remove it from Blocked by or Blocking.');
  });

  it('asks for another parent and keeps the note of the server', () => {
    expect(refusalText('setting parent would create cycle: [d-1 e-1 d-1] (a child waits with its parent)')).toBe(
      'This parent would make a loop: d-1, e-1. Choose another parent. Note: a child waits with its parent.'
    );
  });

  it('keeps every other refusal', () => {
    expect(refusalText('the disk is full')).toBe('the disk is full');
  });
});

describe('refusedField', () => {
  const field = (message: string) => refusedField(refusalText(message));
  const note = '(a child is blocked while its parent is blocked and counts as done once its parent is done)';

  it('names the field by what was refused, not by the words of the note', () => {
    expect(field(`adding blocked-by relationship would create cycle: [d-1 d-2 d-1] ${note}`)).toBe('blockedBy');
    expect(field(`adding blocking relationship would create cycle: [d-1 d-2 d-1] ${note}`)).toBe('blocking');
    expect(field(`would create cycle: [d-1 d-2 d-1] ${note}`)).toBe('links');
    expect(field(`setting parent would create cycle: [d-1 e-1 d-1] ${note}`)).toBe('parent');
  });

  // Every text of `pkg/itemgraph` and `pkg/itemcore` about a parent, a link or a prefix, as the server sends it.
  it.each([
    ['parent item not found: d-9', 'parent'],
    ['milestone items cannot have a parent', 'parent'],
    ['task items can only have epic or feature as parent, not task', 'parent'],
    ['d-1: task items can only have epic as parent, not milestone', 'parent'],
    ['d-1: parent item not found: d-9', 'parent'],
    ['prefix "nope-" is not configured: list it in lif.extra_prefixes (allowed: ["demo-"])', 'prefix'],
    ['invalid prefix "1-": must start with a letter and contain only letters, digits and single hyphens', 'prefix'],
    ['blocker item not found: d-9', 'blockedBy'],
    ['item cannot be blocked by itself', 'blockedBy'],
    ['target item not found: d-9', 'blocking'],
    ['blocking target item not found: d-9', 'blocking'],
    ['item cannot block itself', 'blocking'],
    ['d-1 already blocks d-2', 'links'],
    ['d-1 already blocks d-3 (Waves hides this link)', 'links'],
    ['would create cycle: new item both blocks and is blocked by d-1', 'links'],
    ['d-1: epic items cannot be a child of task items (child d-2)', undefined],
    ['the parent is blocked: no prefix', undefined]
  ])('%s: %s', (message, expected) => {
    expect(field(message)).toBe(expected);
  });

  it('calls the unsaved item by one name', () => {
    expect(refusalText('would create cycle: [<new item> d-1 d-2 <new item>]')).toBe('This link would make a loop: the new item, d-1, d-2. Remove it from Blocked by or Blocking.');
  });

  it('gives no advice where no list holds the link', () => {
    expect(withoutAdvice(refusalText(`adding blocked-by relationship would create cycle: [d-1 d-2 d-1] ${note}`))).toBe(
      `This link would make a loop: d-1, d-2. Note: ${note.slice(1, -1)}.`
    );
  });
});

describe('what the Waves board reads from the server\u2019s text', () => {
  it('names the path of a refused loop, from an item back to it, with the note', () => {
    expect(loopOf('adding blocked-by relationship would create cycle: [d-1 d-2 d-1]')).toEqual({ path: ['d-1', 'd-2', 'd-1'], note: undefined });
    expect(loopOf('adding blocked-by relationship would create cycle: [d-1 e-1 d-1] (a child waits with its parent)')).toEqual({ path: ['d-1', 'e-1', 'd-1'], note: 'a child waits with its parent' });
    expect(loopOf('d-1 already blocks d-2')).toBeNull();
  });

  it('knows a refused duplicate, and whether the board hides its arrow', () => {
    expect(duplicateOf('d-1 already blocks d-2')).toEqual({ hidden: false });
    expect(duplicateOf('d-1 already blocks d-3 (Waves hides this link)')).toEqual({ hidden: true });
    expect(duplicateOf('adding blocked-by relationship would create cycle: [d-1 d-2 d-1]')).toBeNull();
  });
});
