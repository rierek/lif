import { describe, expect, it, vi } from 'vitest';
import { wavesSearch } from './show-waves';

// The client needs a document; the search of the board does not.
vi.mock('@/lib/client', () => ({ client: {} }));

describe('wavesSearch', () => {
  it('opens the waves of an item without search, filters, Ready and saved view; settings and columns stay', () => {
    const from = { view: 'q=a&f.status=todo&x.type=bug&ready=1&scope=old&sort=title&hide=id&view=roadmap&path=0&saved=v-1' };
    expect(wavesSearch(from, 'demo-e002').view).toBe('scope=demo-e002&sort=title&hide=id&view=waves&path=0');
    expect(wavesSearch({}, 'demo-e002').view).toBe('view=waves&scope=demo-e002');
  });
});
