import { describe, expect, it } from 'vitest';
import { buildWorkflow } from '@/lib/workflow';
import { workflow as data } from '@/testing/items';
import { mergeOrder, moveColumn, statusColumnsOf, writtenOrder } from './column-order';

const workflow = buildWorkflow(data);
/** The statuses of the owner's project: the five built in ones, then two of its own, as the server lists them. */
const owners = buildWorkflow({ ...data, statuses: [...data.statuses, ...['to-review', 'accepted'].map((name) => ({ ...data.statuses[1]!, name }))] });
const names = (w: typeof workflow, rows: { status: string }[] = [], saved: string[] = []) => statusColumnsOf(w, rows, saved).statuses.map((status) => status.name);

describe('column order', () => {
  it('criterion 1: shows the statuses in the flow of work: draft, todo, in-progress, then the finished ones', () => {
    expect(names(workflow)).toEqual(['draft', 'todo', 'in-progress', 'completed', 'scrapped']);
    expect(names(owners)).toEqual(['draft', 'todo', 'in-progress', 'to-review', 'accepted', 'completed', 'scrapped']);
  });

  it('criterion 1: puts the statuses the configuration lacks last, by name', () => {
    expect(names(workflow, [{ status: 'waiting' }, { status: 'idea' }])).toEqual(['draft', 'todo', 'in-progress', 'completed', 'scrapped', 'idea', 'waiting']);
  });

  it('criterion 3: takes a saved order; a column it lacks goes behind its default left neighbour, an unknown name stays in the order only', () => {
    expect(names(workflow, [], ['completed', 'gone', 'draft'])).toEqual(['completed', 'scrapped', 'draft', 'todo', 'in-progress']);
    expect(mergeOrder(['a', 'b', 'c'], ['c', 'gone', 'a'])).toEqual(['c', 'gone', 'a', 'b']);
    expect(mergeOrder(['a', 'b'], ['b'])).toEqual(['a', 'b']);
  });

  it('criterion 2: moves a column past the next shown one, over hidden ones, and not past an end', () => {
    const order = ['draft', 'todo', 'in-progress', 'completed'];
    const shown = ['draft', 'in-progress', 'completed'];
    expect(moveColumn(order, 'draft', 1, shown)).toEqual(['in-progress', 'todo', 'draft', 'completed']);
    expect(moveColumn(order, 'in-progress', -1, shown)).toEqual(['in-progress', 'todo', 'draft', 'completed']);
    expect(moveColumn(order, 'draft', -1, shown)).toBe(order);
    expect(moveColumn(order, 'completed', 1, shown)).toBe(order);
  });

  it('criterion 3: writes nothing for the default order', () => {
    expect(writtenOrder(['a', 'b'], ['a', 'b'])).toEqual([]);
    expect(writtenOrder(['b', 'a'], ['a', 'b'])).toEqual(['b', 'a']);
  });
});
