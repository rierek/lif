import { expect, test } from 'vitest';
import { idTailStart } from '@/lib/split-id';

test('an ID keeps its part after the last hyphen, or its last characters where that part is long or missing', () => {
  const kept = (id: string) => id.slice(idTailStart(id));
  expect(kept('harbor-ledger-ab12')).toBe('-ab12');
  expect(kept('harbor-ledgerprojectab12')).toBe('ctab12');
  expect(kept('harborledgerprojectab12')).toBe('ctab12');
  expect(kept('ab12')).toBe('ab12');
  expect(kept('sproutling-feature-0042-a-very-long-identifier')).toBe('tifier');
});
