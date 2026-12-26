import { describe, expect, it } from 'vitest';
import { createState, type CreateFacts } from './create-state';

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

  it('asks for a deliberate second try after a missing answer', () => {
    expect(createState({ ...facts, unanswered: true })).toMatchObject({ off: false, again: true, message: true });
    expect(createState({ ...facts, unanswered: true, sending: true })).toMatchObject({ off: true, again: true });
  });
});
