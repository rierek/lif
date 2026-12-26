import { describe, expect, it } from 'vitest';
import type { Row } from './live-store';
import { byName, matches, orderHits, parseAdd } from './palette';

const row = (id: string, title: string) => ({ id, title }) as Row;

describe('palette matching', () => {
  it('needs every word in one of the names, in any order, without colons or case', () => {
    expect(matches('status: SET', 'Set status', 'change state')).toBe(true);
    expect(matches('state set', 'Set status', 'change state')).toBe(true);
    expect(matches('set priority', 'Set status', 'change state')).toBe(false);
  });

  it('puts names that begin with the text first, then words that do, then the rest', () => {
    const names = (text: string) => byName([{ name: 'Show as list' }, { name: 'Theme: Light' }, { name: 'Trash' }, { name: 'List' }], text).map((entry) => entry.name);
    expect(names('li')).toEqual(['List', 'Show as list', 'Theme: Light', 'Trash']);
  });

  it('puts the ID match first, then titles with every word, then the order of the server', () => {
    const hits = [row('demo-a1', 'Other'), row('demo-b2', 'The m1z8 limit'), row('demo-m1z8', 'Rate'), row('demo-c3', 'Also')];
    expect(orderHits(hits, 'm1z8').map((hit) => hit.id)).toEqual(['demo-m1z8', 'demo-b2', 'demo-a1', 'demo-c3']);
    expect(orderHits(hits, 'DEMO-M1Z8')[0]!.id).toBe('demo-m1z8');
  });
});

describe('create by name', () => {
  it('reads the title and, if one is named, the type', () => {
    expect(parseAdd('add: Fix login')).toEqual({ type: null, title: 'Fix login' });
    expect(parseAdd('add:bug Fix login')).toEqual({ type: 'bug', title: 'Fix login' });
    expect(parseAdd('ADD: “Fix login”')).toEqual({ type: null, title: 'Fix login' });
    expect(parseAdd('add:bug')).toEqual({ type: 'bug', title: '' });
    expect(parseAdd('add:')).toEqual({ type: null, title: '' });
    expect(parseAdd('add a task')).toBeNull();
  });
});
