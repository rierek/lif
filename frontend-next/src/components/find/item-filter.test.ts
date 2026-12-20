import { describe, expect, it } from 'vitest';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { buildWorkflow } from '@/lib/workflow';
import { workflow } from '@/testing/items';
import { readyFilter, toItemFilter } from './item-filter';

// The default configuration of lif: draft, todo, in-progress, completed, scrapped; milestone, epic, feature (containers), bug, task.
const wf = buildWorkflow(workflow);

const state = (patch: Partial<DataViewState>): DataViewState => ({ ...EMPTY_STATE, ...patch });

describe('toItemFilter', () => {
  it('is undefined for a view that sets nothing, also with sort, hidden columns and a blank search', () => {
    expect(toItemFilter(EMPTY_STATE, wf)).toBeUndefined();
    expect(toItemFilter(state({ search: '   ', sort: [{ id: 'title', desc: true }], hidden: ['id'], mode: 'list' }), wf)).toBeUndefined();
  });

  it('maps search, include and exclude values of the four fields', () => {
    const filter = toItemFilter(
      state({
        search: ' login ',
        facets: {
          status: { include: ['todo', 'in-progress'], exclude: [] },
          type: { include: [], exclude: ['epic'] },
          priority: { include: ['high'], exclude: ['low'] },
          tags: { include: ['ui'], exclude: ['wip'] }
        }
      }),
      wf
    );
    expect(filter).toEqual({
      search: 'login',
      status: ['todo', 'in-progress'],
      excludeType: ['epic'],
      priority: ['high'],
      excludePriority: ['low'],
      tags: ['ui'],
      excludeTags: ['wip']
    });
  });

  it('maps the Blocked and Blocking fields (Yes and No) and the scope', () => {
    const field = (id: string, choice: { include: string[]; exclude: string[] }) => state({ facets: { [id]: choice } });
    expect(toItemFilter(field('blocked', { include: ['Yes'], exclude: [] }), wf)).toEqual({ isBlocked: true });
    expect(toItemFilter(field('blocked', { include: [], exclude: ['Yes'] }), wf)).toEqual({ isBlocked: false });
    expect(toItemFilter(field('blocking', { include: ['Yes'], exclude: [] }), wf)).toEqual({ hasBlocking: true });
    expect(toItemFilter(field('blocking', { include: [], exclude: ['Yes'] }), wf)).toEqual({ noBlocking: true });
    expect(toItemFilter(state({ scope: 'x-1' }), wf)).toEqual({ descendantsOf: 'x-1' });
  });

  it('finds nothing when the Yes/No boxes leave no row, and does not filter when both show', () => {
    expect(toItemFilter(state({ facets: { blocked: { include: [], exclude: ['Yes', 'No'] } } }), wf)).toEqual({ status: [''] });
    expect(toItemFilter(state({ facets: { blocked: { include: ['Yes', 'No'], exclude: [] } } }), wf)).toBeUndefined();
  });

  it('leaves out "no value" and a field the server does not know', () => {
    expect(toItemFilter(state({ facets: { priority: { include: [''], exclude: [] }, title: { include: ['a'], exclude: [] } } }), wf)).toBeUndefined();
  });

  describe('Ready', () => {
    // pkg/itemgraph/filters.go ApplyReadyFilter: not blocked, no in-progress or draft, no archive status, no implicit terminal status
    // (an ancestor that is completed or scrapped), no container type (rank 1 to 3).
    const cli = { isBlocked: false, excludeImplicitTerminal: true, excludeStatus: ['in-progress', 'draft', 'completed', 'scrapped'], excludeType: ['milestone', 'epic', 'feature'] };
    const sorted = (f: ReturnType<typeof readyFilter>) => ({ ...f, excludeStatus: [...f.excludeStatus!].sort(), excludeType: [...f.excludeType!].sort() });

    it('asks the server for the rule of the CLI', () => {
      expect(sorted(readyFilter(wf))).toEqual(sorted(cli));
      expect(sorted(toItemFilter(state({ ready: true }), wf)!)).toEqual(sorted(cli));
    });

    it('reads blocked as the server does, an ancestor included: isBlocked, never the direct-only isExplicitlyBlocked', () => {
      const filter = toItemFilter(state({ ready: true }), wf)!;
      expect(filter.isBlocked).toBe(false);
      expect(filter).not.toHaveProperty('isExplicitlyBlocked');
      expect(filter.excludeImplicitTerminal).toBe(true);
    });

    it('keeps the other fields and adds its exclusions to theirs', () => {
      const filter = toItemFilter(state({ ready: true, facets: { type: { include: [], exclude: ['bug'] }, status: { include: [], exclude: ['draft'] } } }), wf)!;
      expect([...filter.excludeType!].sort()).toEqual(['bug', 'epic', 'feature', 'milestone']);
      expect([...filter.excludeStatus!].sort()).toEqual(['completed', 'draft', 'in-progress', 'scrapped']);
    });

    it('finds nothing together with Blocked: Yes, and still filters with Blocked: No', () => {
      expect(toItemFilter(state({ ready: true, facets: { blocked: { include: ['Yes'], exclude: [] } } }), wf)).toEqual({ status: [''] });
      expect(toItemFilter(state({ ready: true, facets: { blocked: { include: ['No'], exclude: [] } } }), wf)!.isBlocked).toBe(false);
    });
  });
});
