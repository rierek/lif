import { describe, expect, it } from 'vitest';
import { forbiddenInFirstLoad, forbiddenWithPart, type ChunkInfo } from './first-load-guard';

const chunk = (fileName: string, o: Partial<ChunkInfo> = {}): ChunkInfo => ({ fileName, isEntry: false, imports: [], moduleIds: [], ...o });
const editor = [/\/node_modules\/@codemirror\//];

describe('forbiddenInFirstLoad', () => {
  it('finds a forbidden module merged into the entry chunk (no chunk name shows it)', () => {
    const entry = chunk('index.js', { isEntry: true, moduleIds: ['/app/src/main.tsx', '/app/node_modules/@codemirror/view/dist/index.js'] });
    expect(forbiddenInFirstLoad([entry], editor)).toHaveLength(1);
  });

  it('follows static imports, also through a chunk without a forbidden name', () => {
    const entry = chunk('index.js', { isEntry: true, imports: ['shared.js'] });
    const shared = chunk('shared.js', { moduleIds: ['/app/node_modules/.pnpm/x/node_modules/@codemirror/state/a.js'] });
    expect(forbiddenInFirstLoad([entry, shared], editor)[0]).toContain('shared.js');
  });

  it('accepts a forbidden module in a chunk that only a dynamic import reaches', () => {
    const entry = chunk('index.js', { isEntry: true });
    const lazy = chunk('editor.js', { moduleIds: ['/app/node_modules/@codemirror/view/a.js'] });
    expect(forbiddenInFirstLoad([entry, lazy], editor)).toEqual([]);
  });

  it('finds a forbidden module under an id with backslashes, and a part by such an id', () => {
    const entry = chunk('index.js', { isEntry: true, moduleIds: ['C:\\app\\node_modules\\@codemirror\\view\\index.js'] });
    expect(forbiddenInFirstLoad([entry], editor)).toHaveLength(1);
    expect(forbiddenWithPart([entry], /\/node_modules\/@codemirror\//, editor)).toHaveLength(1);
  });

  it('survives an import cycle', () => {
    const a = chunk('a.js', { isEntry: true, imports: ['b.js'] });
    const b = chunk('b.js', { imports: ['a.js'] });
    expect(forbiddenInFirstLoad([a, b], editor)).toEqual([]);
  });
});

describe('forbiddenWithPart', () => {
  const view = chunk('view.js', { moduleIds: ['/app/src/routes/view.tsx'], imports: ['shared.js'] });
  const flow = ['/app/node_modules/@xyflow/react/index.js'];

  it('finds a module the part imports statically, and not one behind its dynamic import', () => {
    expect(forbiddenWithPart([view, chunk('shared.js', { moduleIds: flow })], /view\.tsx$/, [/@xyflow/])).toHaveLength(1);
    expect(forbiddenWithPart([view, chunk('shared.js'), chunk('canvas.js', { moduleIds: flow })], /view\.tsx$/, [/@xyflow/])).toEqual([]);
  });

  it('fails for a part that no chunk holds', () => {
    expect(forbiddenWithPart([view], /gone\.tsx$/, [/@xyflow/])[0]).toContain('no chunk holds');
  });
});
