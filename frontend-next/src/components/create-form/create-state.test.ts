import { describe, expect, it } from 'vitest';
import { createState, refusalText, type CreateFacts } from './create-state';

const facts: CreateFacts = { connection: null, sending: false, unanswered: false, refused: false, titleEmpty: false };

describe('createState', () => {
  it('holds Create back while nothing can be sent', () => {
    expect(createState({ ...facts, titleEmpty: true }).off).toBe(true);
    expect(createState({ ...facts, sending: true }).off).toBe(true);
    expect(createState({ ...facts, connection: 'stale' }).off).toBe(true);
    expect(createState(facts)).toEqual({ line: '', off: false, message: false, again: false });
  });

  it('leaves Create on for a read-only server and after a refusal', () => {
    expect(createState({ ...facts, connection: 'read-only' }).off).toBe(false);
    expect(createState({ ...facts, refused: true })).toMatchObject({ line: 'Not created.', off: false, message: true, again: false });
  });

  it('says a refused prefix and a cycle in the words of the form, and keeps every other refusal', () => {
    expect(refusalText('prefix "nope-" is not configured: list it in lif.extra_prefixes (allowed: ["demo-" "acme-"])')).toBe('Not an allowed prefix. Allowed: demo-, acme-');
    expect(refusalText('would create cycle: new item both blocks and is blocked by demo-1')).toBe('would create cycle: new item both blocks and is blocked by demo-1. Remove it from Blocked by or Blocking.');
    expect(refusalText('the disk is full')).toBe('the disk is full');
  });

  it('asks for a deliberate second try after a missing answer', () => {
    expect(createState({ ...facts, unanswered: true })).toMatchObject({ off: false, again: true, message: true });
    expect(createState({ ...facts, unanswered: true, sending: true })).toMatchObject({ off: true, again: true });
  });
});
