import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { ancestorPaths, closeDetail, ensureParentsBelow } from './history';

const at = (path: string, base = '/lif') => createMemoryHistory({ initialEntries: [base + path] });
const here = (h: ReturnType<typeof at>) => h.location.pathname;

describe('ancestorPaths', () => {
  it('lists parents outermost first', () => {
    expect(ancestorPaths('/items/x/details')).toEqual(['/items', '/items/x']);
    expect(ancestorPaths('/items/x/')).toEqual(['/items']);
    expect(ancestorPaths('/items')).toEqual([]);
    expect(ancestorPaths('/')).toEqual([]);
  });
});

describe('ensureParentsBelow', () => {
  it('puts the parents below a deep link, so Back shows the list', () => {
    const h = at('/items/x');
    ensureParentsBelow(h, '/lif');
    expect(here(h)).toBe('/lif/items/x');
    h.back();
    expect(here(h)).toBe('/lif/items');
    expect(h.canGoBack()).toBe(false);
  });

  it('builds the whole chain for a detail pane and keeps search and hash', () => {
    const h = at('/items/x/details?tab=1#top');
    ensureParentsBelow(h, '/lif');
    expect(h.location.href).toBe('/lif/items/x/details?tab=1#top');
    h.back();
    expect(here(h)).toBe('/lif/items/x');
    h.back();
    expect(here(h)).toBe('/lif/items');
  });

  it('works at the origin root', () => {
    const h = at('/items/x', '');
    ensureParentsBelow(h, '/');
    h.back();
    expect(here(h)).toBe('/items');
  });

  it('leaves a list, and an entry that already has history below it, alone', () => {
    const list = at('/items');
    ensureParentsBelow(list, '/lif');
    expect(list.canGoBack()).toBe(false);

    const h = at('/items');
    h.push('/lif/items/x');
    ensureParentsBelow(h, '/lif');
    h.back();
    expect(here(h)).toBe('/lif/items');
    expect(h.canGoBack()).toBe(false);
  });
});

describe('closeDetail', () => {
  it('steps back to the list after a row was opened', () => {
    const h = at('/items');
    h.push('/lif/items/x');
    closeDetail(h, '/lif');
    expect(here(h)).toBe('/lif/items');
    h.forward();
    expect(here(h)).toBe('/lif/items/x');
  });

  it('steps back over the whole chain of a deep link', () => {
    const h = at('/items/x/details');
    ensureParentsBelow(h, '/lif');
    closeDetail(h, '/lif');
    expect(here(h)).toBe('/lif/items');
  });

  it('replaces the entry when there is nothing below to step back to', () => {
    const h = at('/items/x');
    closeDetail(h, '/lif');
    expect(here(h)).toBe('/lif/items');
    expect(h.canGoBack()).toBe(false);
  });
});
