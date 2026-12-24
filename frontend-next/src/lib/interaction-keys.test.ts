import { describe, expect, it } from 'vitest';
import tableModel from '@/components/data-table/data-table-model.ts?raw';
import table from '@/components/data-table/data-table.tsx?raw';
import itemTable from '@/components/items-table/item-table.tsx?raw';
import { INTERACTIONS, type Interaction, type InteractionScope } from './interactions';
import treeKeys from './use-tree-keys.ts?raw';

/**
 * The list and the tree handle their keys themselves (the table is a kit copy). The help reads the interaction map, so a key that
 * a handler gets and the map does not hold would be missing there: this reads the handlers.
 */

const all = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map((match) => match[1]!);

/** The keys the map holds for the scopes, without the held modifier. */
const mapped = (...scopes: InteractionScope[]) =>
  new Set((INTERACTIONS as readonly Interaction[]).filter((entry) => scopes.includes(entry.scope)).flatMap((entry) => (entry.keys ?? []).map((key) => key.replace(/^(Mod|Shift)\+/, ''))));

describe('the map holds every key a list handles', () => {
  it.each([
    ['the table', all(table, /\be\.key(?:\.toLowerCase\(\))? === "([^"]+)"/g), ['list', 'item']],
    ['the table’s movement', all(tableModel, /\bkey === "([^"]+)"/g), ['list']],
    ['the sections of the item table', all(itemTable, /folding = \{([^}]*)\}/g).flatMap((body) => all(body, /(\w+):/g)), ['list']],
    ['the Roadmap tree', all(treeKeys, /case '([^']+)':/g), ['roadmap']]
  ] as const)('%s', (_, handled, scopes) => {
    expect(handled.length).toBeGreaterThan(2);
    expect(handled.filter((key) => !mapped(...scopes).has(key))).toEqual([]);
  });
});
