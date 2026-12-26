import { describe, expect, it, vi } from 'vitest';
import { roadmapSearch } from './show-in-roadmap';

// The client needs a document; the search of the Roadmap does not.
vi.mock('@/lib/client', () => ({ client: {} }));

describe('roadmapSearch', () => {
  const from = { view: 'q=a&f.status=todo&x.type=bug&ready=1&scope=old&sort=title&view=board&hidedone=1&fold=0&saved=v-1', item: ['demo-e002'] };

  it('opens the plain Roadmap: no search, filters, Ready, scope or saved view; sort and settings stay, the drawer goes', () => {
    expect(roadmapSearch(from, false)).toEqual({ view: 'sort=title&view=roadmap&hidedone=1&fold=0' });
  });

  it('turns Hide done off where it would hide the item', () => {
    expect(roadmapSearch(from, true)).toEqual({ view: 'sort=title&view=roadmap&fold=0' });
  });
});
