import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import type { Workflow } from '@/lib/workflow';
import { findColumns } from './find-columns';

const workflow = {
  statuses: [{ name: 'todo' }],
  types: [{ name: 'task' }],
  priorities: [{ name: 'high' }, { name: 'normal' }],
  defaults: { priority: 'normal' }
} as unknown as Workflow;
const priority = findColumns(workflow, []).find((c) => c.id === 'priority')!;

describe('findColumns', () => {
  it.each([null, undefined, ''])('counts an item with priority %j under the default priority, as the server reads it', (value) => {
    const row = { priority: value } as unknown as Row;
    expect(priority.facet!(row)).toEqual(['normal']);
    expect(priority.value(row)).toBe('normal');
  });

  it('keeps a set priority', () => {
    expect(priority.facet!({ priority: 'high' } as Row)).toEqual(['high']);
  });
});
