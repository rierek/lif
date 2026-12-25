import { describe, expect, it } from 'vitest';
import { boardOf, fair, FAIR, manyCards } from '@/testing/waves';
import { cardName, edgeName, firstView, fitView, hasLoose, intoView, keptCard, loopEdges, move, summary, wavesOf } from './waves';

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

it('fits a small board into the pane and shows a large one from its top left corner at 0.8', () => {
  const pane = { width: 1152, height: 600 };
  const small = firstView(board, pane);
  expect(small).toEqual(fitView(board, pane));
  expect(small.zoom).toBeGreaterThanOrEqual(0.6);
  for (const node of board.nodes) expect(intoView(node, small, pane)).toBeNull();
  const large = boardOf(manyCards(), 'demo-big');
  expect(firstView(large, pane).zoom).toBe(0.8);
  expect(fitView(large, pane).zoom).toBeLessThan(0.6);
  const far = large.nodes.at(-1)!;
  const moved = intoView(far, firstView(large, pane), pane)!;
  expect(moved.zoom).toBe(0.8);
  expect(intoView(far, moved, pane)).toBeNull();
});

it('moves only the axis on which a card is cut', () => {
  const node = { column: 3, row: 0 };
  expect(intoView(node, { x: 0, y: 20, zoom: 1 }, { width: 600, height: 400 })).toEqual({ zoom: 1, x: 300 - (912 + 120), y: 20 });
});

it('names a card and an arrow for a screen reader', () => {
  const node = board.nodes.find((entry) => entry.item.id === 'demo-w02')!;
  expect(cardName(node, { wave: 'Wave 2', waitsFor: 1, blocks: 1, critical: true, outside: false, matches: false })).toBe(
    'demo-w02: Sign up the food stalls (in-progress), wave 2, waits for 1, blocks 1, critical path, does not match the filter'
  );
  const hidden = board.edges.find((edge) => edge.hidden)!;
  expect(edgeName(hidden, (id) => id, false)).toBe('demo-w01 blocks demo-w04, redundant');
  expect(edgeName({ ...hidden, lifted: true }, (id) => id, true)).toBe('demo-w01 blocks demo-w04, closes a loop, through items inside them');
});
