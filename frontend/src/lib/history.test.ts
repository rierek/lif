import { describe, expect, it } from 'vitest';
import { closeStep, OPENED_HERE } from './history';

const at = (state: object) => ({ location: { state: { __TSR_index: 1, ...state } } }) as Parameters<typeof closeStep>[0];

describe('closeStep', () => {
  it('goes one step back only on the entry an open pushed', () => {
    expect(closeStep(at(OPENED_HERE))).toBe('back');
  });

  it('replaces on any other entry (a deep link, or an entry a view change wrote)', () => {
    expect(closeStep(at({}))).toBe('replace');
  });
});
