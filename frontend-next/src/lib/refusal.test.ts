import { describe, expect, it } from 'vitest';
import { refusalText } from './refusal';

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
