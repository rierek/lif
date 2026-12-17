import { describe, expect, it } from 'vitest';
import { buildBurst, buildItems, itemFile, MIN_ITEMS } from './gen-store.mjs';

describe('gen-store', () => {
  const items = buildItems(2100);
  const byId = new Map(items.map((i) => [i.id, i]));
  const rank: Record<string, number> = { milestone: 1, epic: 2, feature: 3, task: 4 };

  it('makes exactly N items with unique ids and titles', () => {
    expect(items).toHaveLength(2100);
    expect(byId.size).toBe(2100);
    expect(new Set(items.map((i) => i.title)).size).toBe(2100);
  });

  it('builds the hierarchy: every parent is one level up and comes first', () => {
    const seen = new Set<string>();
    for (const item of items) {
      if (item.type === 'milestone') expect(item.parent).toBeNull();
      else expect(rank[byId.get(item.parent)!.type]).toBe(rank[item.type] - 1);
      if (item.parent) expect(seen.has(item.parent)).toBe(true);
      seen.add(item.id);
    }
    expect(items.filter((i) => i.type === 'task')).toHaveLength(2100 - MIN_ITEMS);
  });

  it('links blockers to earlier tasks only (no cycle), at the expected rate', () => {
    const blocked = items.filter((i) => i.blockedBy.length);
    expect(blocked.length).toBeGreaterThan(100);
    expect(blocked.length).toBeLessThan(350);
    const position = new Map(items.map((i, n) => [i.id, n]));
    for (const item of blocked) {
      expect(item.type).toBe('task');
      for (const id of item.blockedBy) {
        expect(byId.get(id)!.type).toBe('task');
        expect(position.get(id)!).toBeLessThan(position.get(item.id)!);
      }
    }
  });

  it('gives every item one to three tags and a realistic body size', () => {
    for (const item of items) {
      expect(item.tags.length).toBeGreaterThanOrEqual(1);
      expect(item.tags.length).toBeLessThanOrEqual(3);
      expect(item.body.length).toBeGreaterThanOrEqual(80);
      expect(item.body.length).toBeLessThanOrEqual(2500);
    }
    const total = items.reduce((sum, i) => sum + i.body.length, 0);
    expect(total / items.length).toBeGreaterThan(300);
  });

  it('is deterministic per seed', () => {
    expect(buildItems(500)).toEqual(buildItems(500));
    expect(buildItems(500, 2)).not.toEqual(buildItems(500, 1));
  });

  it('refuses a count below the container levels', () => {
    expect(() => buildItems(MIN_ITEMS - 1)).toThrow(/at least/);
  });

  it('writes front matter with parent, tags and blocked_by', () => {
    const blocked = items.find((i) => i.blockedBy.length)!;
    const { name, text } = itemFile(blocked);
    expect(name).toMatch(/^perf-[a-z0-9]{4}--task-[0-9-]+\.md$/);
    expect(text).toContain(`parent: ${blocked.parent}\n`);
    expect(text).toContain(`blocked_by:\n    - ${blocked.blockedBy[0]}\n`);
    expect(text).toContain(`tags:\n    - ${blocked.tags[0]}\n`);
  });

  it('makes a burst that fits the store: new ids and titles, parents that are features, no blockers', () => {
    const burst = buildBurst(items, 200);
    expect(burst).toHaveLength(200);
    expect(new Set([...items, ...burst].map((i) => i.id)).size).toBe(2300);
    expect(new Set([...items, ...burst].map((i) => i.title)).size).toBe(2300);
    for (const task of burst) {
      expect(byId.get(task.parent)!.type).toBe('feature');
      expect(task.blockedBy).toEqual([]);
    }
  });
});
