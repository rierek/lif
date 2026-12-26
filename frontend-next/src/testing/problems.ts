// Sample findings of the integrity report for stories and unit tests. Fixed values only.
import type { Finding } from '@/lib/problems';

type Fields = Partial<Finding> & Pick<Finding, 'rule'>;

/** A finding with everything empty that `fields` do not set. */
export const finding = (fields: Fields): Finding => ({
  itemIds: [],
  items: [],
  field: '',
  value: '',
  via: [],
  file: '',
  reason: '',
  conflictLine: 0,
  worktree: '',
  text: `${fields.rule}: see lif check`,
  fixable: true,
  warning: false,
  ...fields
});

const item = (id: string, title: string) => ({ id, title });

export const BROKEN_LINK = finding({ rule: 'broken-link', itemIds: ['demo-t1'], items: [item('demo-t1', 'Rate limit')], field: 'blocked_by', value: 'demo-x9' });
export const CONFLICTED_FILE = finding({ rule: 'unreadable-file', file: 'demo-k2--login.md', reason: 'Git conflict markers', conflictLine: 4, fixable: false });
export const REDUNDANT = finding({
  rule: 'redundant-edge',
  itemIds: ['demo-b', 'demo-d'],
  items: [item('demo-b', 'Build'), item('demo-d', 'Deploy'), item('demo-c', 'Test')],
  via: ['demo-c'],
  warning: true
});
