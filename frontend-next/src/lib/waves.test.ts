import { describe, expect, it } from 'vitest';
import { boardOf, fair, FAIR, manyCards } from '@/testing/waves';
import { arrowsOf, blockedFromOutside, blockersOf, cardName, cardsOfPath, pathArrows, walk, cutEdges, edgeName, FIRST_VIEW, fitView, gapPath, hasLoose, inRow, intoView, keptCard, loopEdges, loopsOf, loopWarning, move, mutualNote, redundantCount, summary, wavesOf, type Board, type WaveNode } from './waves';

const board = boardOf(fair, FAIR);
const ids = (nodes: { item: { id: string } }[]) => nodes.map((node) => node.item.id);

describe('numbering', () => {
  it('names column 0 "Not linked" when it holds a child without link and order, and counts the waves from the next one', () => {
    expect(hasLoose(board)).toBe(true);
    expect(wavesOf(board).map((wave) => [wave.title, ids(wave.nodes)])).toEqual([
      ['Not linked', ['demo-w06']],
      ['Wave 1', ['demo-w01']],
      ['Wave 2', ['demo-w02', 'demo-w03']],
      ['Wave 3', ['demo-w04']],
      ['Wave 4', ['demo-w05']]
    ]);
    expect(summary(board)).toBe('4 waves · 1 redundant');
  });

  it('starts with Wave 1 in column 0 when every child has a link or an order', () => {
    const linked = boardOf(fair.filter((row) => row.id !== 'demo-w06'), FAIR);
    expect(wavesOf(linked)[0]).toMatchObject({ title: 'Wave 1', loose: false });
    expect(summary({ nodes: linked.nodes, edges: [] })).toBe('No dependencies yet');
  });
});

describe('moves', () => {
  it('walks the wave with up and down and stops at its ends', () => {
    expect(move(board, 'demo-w02', 'ArrowDown')).toBe('demo-w03');
    expect(move(board, 'demo-w03', 'ArrowDown')).toBe('demo-w03');
    expect(move(board, 'demo-w02', 'ArrowUp')).toBe('demo-w02');
  });

  it('goes to the nearest row of the next wave with left and right', () => {
    expect(move(board, 'demo-w03', 'ArrowRight')).toBe('demo-w04');
    expect(move(board, 'demo-w04', 'ArrowLeft')).toBe('demo-w02');
    expect(move(board, 'demo-w05', 'ArrowRight')).toBe('demo-w05');
  });

  it('jumps to the first and last card of the board', () => {
    expect(move(board, 'demo-w04', 'Home')).toBe('demo-w06');
    expect(move(board, 'demo-w01', 'End')).toBe('demo-w05');
  });

  it('keeps the focused item through a new layout, else takes the nearest of its wave, else the first', () => {
    const without = boardOf(fair.filter((row) => row.id !== 'demo-w03'), FAIR);
    expect(keptCard(board, without, 'demo-w04')).toBe('demo-w04');
    expect(keptCard(board, without, 'demo-w03')).toBe('demo-w02');
    expect(keptCard(undefined, without, 'demo-gone')).toBe('demo-w06');
  });
});

it('tells a link that closes a loop (cut as the server cuts it) from a redundant one', () => {
  const rows = fair.map((row) => (row.id === 'demo-w01' ? { ...row, blockedByIds: ['demo-w05'] } : row));
  const looped = boardOf(rows, FAIR);
  expect([...loopEdges(looped)].map((edge) => `${edge.from}>${edge.to}`)).toEqual(['demo-w01>demo-w02', 'demo-w01>demo-w04']);
  expect([...loopEdges(board)]).toEqual([]);
});

it('starts at full size at the top left; Fit shows all, and a far card comes into view at the same zoom', () => {
  const pane = { width: 1152, height: 600 };
  expect(FIRST_VIEW.zoom).toBe(1);
  const small = fitView(board, pane);
  for (const node of board.nodes) expect(intoView(node, small, pane)).toBeNull();
  const large = boardOf(manyCards(), 'demo-big');
  expect(fitView(large, pane).zoom).toBeLessThan(0.6);
  const far = large.nodes.at(-1)!;
  const moved = intoView(far, FIRST_VIEW, pane)!;
  expect(moved.zoom).toBe(1);
  expect(intoView(far, moved, pane)).toBeNull();
});

/**
 * A board of cards `a b c …` with one link per pair of letters; columns in letter order, a link that runs left hidden as the server
 * hides it. A pair followed by `~` is lifted.
 */
function linked(names: string, links: string[]): Board {
  const node = (id: string, column: number) => ({ column, row: 0, critical: false, item: { ...board.nodes[0]!.item, id } });
  return { nodes: [...names].map(node), edges: links.map(([from, to, lifted]) => ({ from: from!, to: to!, hidden: from! >= to!, lifted: lifted === '~', critical: false })) };
}

const arrows = (edges: Set<{ from: string; to: string }>) => [...edges].map((edge) => `${edge.from}${edge.to}`);

describe('loops', () => {
  it('finds none in a chain with a shortcut', () => {
    expect(loopsOf(linked('abc', ['ab', 'bc', 'ac']))).toEqual({ broken: [], mutual: [] });
    expect(loopsOf(board)).toEqual({ broken: [], mutual: [] });
  });

  it('names every card of a loop, also one no backward arrow touches, and nothing else of the chain around it', () => {
    const loop = linked('abcde', ['ab', 'bc', 'cd', 'db', 'de']);
    expect(loopsOf(loop)).toEqual({ broken: [['b', 'c', 'd']], mutual: [] });
    expect(arrows(loopEdges(loop))).toEqual(['db']);
  });

  it('keeps two loops apart, also when one waits for the other', () => {
    expect(loopsOf(linked('abcde', ['ab', 'ba', 'bc', 'de', 'ed'])).broken).toEqual([['a', 'b'], ['d', 'e']]);
  });

  it('is no error when items inside two cards take turns: no link is marked, and none counts as redundant', () => {
    for (const links of [['ab~', 'ba~'], ['ab', 'ba~'], ['ab~', 'ba']]) {
      const turns = linked('ab', links);
      expect(loopsOf(turns)).toEqual({ broken: [], mutual: [['a', 'b']] });
      expect(loopEdges(turns).size).toBe(0);
      expect(arrows(cutEdges(turns))).toEqual(['ba']);
      expect(redundantCount(turns)).toBe(0);
    }
  });

  it('keeps the error of a direct loop apart from the cards tied to it through their items', () => {
    const both = linked('abc', ['ab', 'ba', 'bc~', 'ca~']);
    expect(loopsOf(both)).toEqual({ broken: [['a', 'b']], mutual: [['a', 'b', 'c']] });
    expect(arrows(loopEdges(both))).toEqual(['ba']);
  });

  it('names three items and counts the rest', () => {
    expect(loopWarning(['A', 'B'])).toBe('“A” and “B” block each other in a loop. Remove one of these links.');
    expect(loopWarning(['A', 'B', 'C'])).toBe('“A”, “B” and “C” block each other in a loop. Remove one of these links.');
    expect(loopWarning(['A', 'B', 'C', 'D', 'E'])).toBe('“A”, “B”, “C” and 2 more block each other in a loop. Remove one of these links.');
    expect(mutualNote(['Export', 'Search'])).toBe('Items inside “Export” and “Search” wait for each other.');
  });
});

describe('blocked from outside', () => {
  const item = (id: string, more: Partial<{ parentId: string | null; status: string; blockedByIds: string[]; blockingIds: string[] }> = {}) => ({
    ...board.nodes[0]!.item,
    id,
    parentId: 'root',
    status: 'todo',
    blockedByIds: [],
    blockingIds: [],
    ...more
  });
  const run = (rows: WaveNode['item'][], cards = ['a', 'b']) => {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const nodes = cards.map((id, column) => ({ column, row: 0, critical: false, item: byId.get(id) ?? item(id, { blockedByIds: ['out'] }) }));
    return [...blockedFromOutside({ nodes, edges: [] }, byId, (status) => status === 'completed')].sort();
  };
  const root = item('root', { parentId: null });

  it('marks a card with an unfinished blocker elsewhere, also when a card blocks it too', () => {
    const rows = [root, item('a'), item('b', { blockedByIds: ['a', 'out'] }), item('out', { parentId: null })];
    expect(run(rows)).toEqual(['b']);
  });

  it('leaves out a blocker that is a card, sits inside one or is finished', () => {
    const rows = [root, item('a'), item('inner', { parentId: 'a', blockingIds: ['b'] }), item('b', { blockedByIds: ['a', 'done'] }), item('done', { parentId: null, status: 'completed' })];
    expect(run(rows)).toEqual([]);
  });

  it('marks every card when the board itself waits for something, and a card the store does not hold by its own links', () => {
    const out = item('out', { parentId: null });
    expect(run([{ ...root, blockedByIds: ['out'] }, item('a'), item('b'), out])).toEqual(['a', 'b']);
    expect(run([root, item('a'), out])).toEqual(['b']);
  });
});

describe('arrows along one row', () => {
  it('go below the row only when they jump over a wave or run backward', () => {
    const at = (column: number, row = 0) => ({ column, row });
    expect(inRow(at(1), at(2))).toBe(false);
    expect(inRow(at(1), at(3))).toBe(true);
    expect(inRow(at(3), at(1))).toBe(true);
    expect(inRow(at(2), at(2))).toBe(true);
    expect(inRow(at(1), at(3, 1))).toBe(false);
  });

  it('run in the gap under the cards, three lanes apart', () => {
    // A card from y 40 to 120, the next row starts at 136.
    for (const [lane, y] of [[0, 124], [1, 128], [2, 132]] as const) {
      expect(gapPath(240, 80, 608, 80, lane)).toContain(`Q252,${y} 260,${y} H580`);
      expect(gapPath(848, 80, 304, 80, lane)).toContain(`Q860,${y} 852,${y} H292`);
    }
  });

  it('end up or down at a target of another row, through the gap before its column', () => {
    // To a row below: along the gap under the source row, then down.
    expect(gapPath(848, 80, 304, 272, 0)).toContain('H292 Q284,124 284,132 V264 Q284,272 292,272 H304');
    // To a row above: up.
    expect(gapPath(848, 272, 304, 80, 0)).toContain('H292 Q284,316 284,308 V88 Q284,80 292,80 H304');
  });

  it('counts the redundant links, not those of a loop', () => {
    expect(redundantCount(board)).toBe(1);
  });
});

it('moves only the axis on which a card is cut', () => {
  const node = { column: 3, row: 0 };
  expect(intoView(node, { x: 0, y: 20, zoom: 1 }, { width: 600, height: 400 })).toEqual({ zoom: 1, x: 300 - (912 + 120), y: 20 });
});

it('counts what stands right of a card as part of it, and keeps the card whole where the two do not fit', () => {
  const node = { column: 0, row: 0 };
  const view = { x: 28, y: 0, zoom: 1 };
  expect(intoView(node, view, { width: 300, height: 400 })).toBeNull();
  expect(intoView(node, view, { width: 300, height: 400 }, 44)?.x).toBe(300 / 2 - (240 + 44) / 2);
  // At the left edge the card is whole and the rest has the most room.
  expect(intoView(node, view, { width: 267, height: 400 }, 44)?.x).toBeCloseTo(0);
  expect(intoView(node, { x: 0, y: 0, zoom: 1 }, { width: 267, height: 400 }, 44)).toBeNull();
});

it('names a card and an arrow for a screen reader', () => {
  const node = board.nodes.find((entry) => entry.item.id === 'demo-w02')!;
  expect(cardName(node, { wave: 'Wave 2', waitsFor: 1, blocks: 1, critical: true, loop: true, outside: false, matches: false })).toBe(
    'demo-w02: Sign up the food stalls (in-progress), wave 2, waits for 1, blocks 1, critical path, in a loop, does not match the filter'
  );
  const hidden = board.edges.find((edge) => edge.hidden)!;
  expect(edgeName(hidden, (id) => id, 'redundant')).toBe('demo-w01 blocks demo-w04, redundant');
  expect(edgeName(hidden, (id) => id, 'loop')).toBe('demo-w01 blocks demo-w04, closes a loop');
  expect(edgeName({ ...hidden, lifted: true }, (id) => id)).toBe('demo-w01 blocks demo-w04, through items inside them');
});

describe('drawing a dependency', () => {
  const names = (edges: { from: string; to: string }[]) => edges.map((edge) => `${edge.from}>${edge.to}`);

  it('dims every card the blocker waits for, directly or not, over hidden arrows too', () => {
    expect([...blockersOf(board, 'demo-w05')].sort()).toEqual(['demo-w01', 'demo-w02', 'demo-w04']);
    expect(blockersOf(board, 'demo-w01').size).toBe(0);
    // A loop in the files ends the walk, and the card itself is not one it waits for.
    const loop = boardOf(fair.map((row) => (row.id === 'demo-w01' ? { ...row, blockedByIds: ['demo-w05'] } : row)), FAIR);
    expect([...blockersOf(loop, 'demo-w05')].sort()).toEqual(['demo-w01', 'demo-w02', 'demo-w04']);
  });

  it('walks the arrows of a card: into it by the row of the blocker, then out by the row of the target, round at the ends', () => {
    const arrows = arrowsOf(board, 'demo-w04');
    // The hidden (redundant) arrow from w01 takes part.
    expect(names(arrows)).toEqual(['demo-w01>demo-w04', 'demo-w02>demo-w04', 'demo-w04>demo-w05']);
    expect(walk(arrows, null, 1)).toBe(arrows[0]);
    expect(walk(arrows, null, -1)).toBe(arrows[2]);
    expect(walk(arrows, arrows[2]!, 1)).toBe(arrows[0]);
    expect(walk(arrows, arrows[0]!, -1)).toBe(arrows[2]);
    expect(walk([], null, 1)).toBeUndefined();
  });

  it('marks the items of a refused loop on the board, also one that sits inside a card', () => {
    const cards = cardsOfPath(board, ['demo-w05', 'inside-w02', 'demo-w02', 'demo-w05'], (id) => (id === 'inside-w02' ? 'demo-w04' : null));
    expect(cards).toEqual(['demo-w05', 'demo-w04', 'demo-w02', 'demo-w05']);
    // The arrows between neighbours of the path, whichever way they run; the refused one is not on the board.
    expect(names([...pathArrows(board, cards)])).toEqual(['demo-w02>demo-w04', 'demo-w04>demo-w05']);
  });
});
