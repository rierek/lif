import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from 'lucide-react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { GridCell, GridRow } from './grid-row';
import { Icon } from './icon';
import { Text } from './text';

/** Sample cells, as ItemRow fills them: a glyph, a title, an ID, an empty meter and menu cell. */
const Cells = ({ title, id }: { title: string; id: string }) => (
  <>
    <GridCell width="glyph">
      <Icon glyph={Box} label="Sample glyph" />
    </GridCell>
    <GridCell width="fill" title={title}>
      {title}
    </GridCell>
    <GridCell width="id">
      <Text variant="id">{id}</Text>
    </GridCell>
    <GridCell width="meter" />
    <GridCell width="menu" />
  </>
);

const meta = {
  title: 'Molecules/GridRow',
  component: GridRow,
  parameters: { layout: 'padded' },
  // A row sits in a grid (a list) or a treegrid (`parameters.grid`).
  decorators: [
    (Story, { parameters }) => (
      <div role={parameters.grid ?? 'grid'} aria-label="Items" className="max-w-4xl">
        <Story />
      </div>
    )
  ],
  argTypes: { tone: { control: 'radio', options: ['default', 'muted', 'dim', 'faint'] } },
  args: { onOpen: fn(), children: <Cells title="Item drawer" id="demo-f004" /> }
} satisfies Meta<typeof GridRow>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A row of a list: no indent, no toggle cell. A click or Enter opens it. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const row = within(canvasElement).getByRole('row');
    await expect(row).not.toHaveAttribute('aria-level');
    row.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledOnce();
  }
};

/** Rows of a tree, levels 0 to 2: indent, guide lines, the toggle on rows with children; level 0 is bold, level 1 medium. */
export const varTree: Story = {
  parameters: { grid: 'treegrid' },
  render: ({ onOpen }) => (
    <>
      <GridRow level={0} expanded onToggle={fn()} toggleLabel="Collapse Items page" onOpen={onOpen}>
        <Cells title="Items page" id="demo-e002" />
      </GridRow>
      <GridRow level={1} expanded onToggle={fn()} toggleLabel="Collapse Item drawer" onOpen={onOpen}>
        <Cells title="Item drawer" id="demo-f004" />
      </GridRow>
      <GridRow level={2} onOpen={onOpen}>
        <Cells title="Return focus to the row that opened the drawer" id="demo-t006" />
      </GridRow>
    </>
  ),
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByRole('row');
    await expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual(['1', '2', '3']);
    await expect(getComputedStyle(within(rows[0]).getByTitle('Items page')).fontWeight).toBe('600');
    await expect(getComputedStyle(within(rows[1]).getByTitle('Item drawer')).fontWeight).toBe('500');
  }
};

/** A roadmap section: the top row heads it (taller, on the shell surface), section lines run from its toggle to the last row, and each row knows its place among its siblings. */
export const varSection: Story = {
  parameters: { grid: 'treegrid' },
  render: ({ onOpen }) => (
    <>
      <GridRow level={0} expanded onToggle={fn()} toggleLabel="Collapse Release" section position={{ inset: 1, size: 2 }} guides={{ start: true, through: [], ends: [] }} onOpen={onOpen}>
        <Cells title="Story-only release" id="story-1" />
      </GridRow>
      <GridRow level={1} position={{ inset: 1, size: 2 }} guides={{ start: false, through: [0], ends: [] }} onOpen={onOpen}>
        <Cells title="Story-only task" id="story-2" />
      </GridRow>
      <GridRow level={1} position={{ inset: 2, size: 2 }} tone="muted" guides={{ start: false, through: [0], ends: [0] }} onOpen={onOpen}>
        <Cells title="Story-only group" id="story-3" />
      </GridRow>
    </>
  ),
  play: async ({ canvasElement }) => {
    const [head, , last] = within(canvasElement).getAllByRole('row');
    await expect(head).toHaveAttribute('aria-setsize', '2');
    await expect(head.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
    await expect(last).toHaveAttribute('aria-posinset', '2');
  }
};

/** The row open beside the list: the current wash. */
export const stateCurrent: Story = { args: { current: true } };

/** The row a way led to ("Show in Roadmap"): the focus ring beside the current wash, also when a pointer brought you there. */
export const stateFound: Story = {
  args: { current: true, found: true },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('row');
    await expect(getComputedStyle(row).outlineStyle).toBe('solid');
    await expect(getComputedStyle(row).outlineWidth).toBe('2px');
  }
};

/** A done row recedes by colour (`tone`: `dim`; `muted` for a group, `faint` for the way to a match or a note). */
export const stateDim: Story = { args: { tone: 'dim' } };

/** The toggle expands and collapses; it does not open the row. */
export const interactionToggle: Story = {
  parameters: { grid: 'treegrid' },
  args: { level: 0, expanded: true, onToggle: fn(), toggleLabel: 'Collapse Item drawer' },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Collapse Item drawer' }));
    await expect(args.onToggle).toHaveBeenCalledOnce();
    await expect(args.onOpen).not.toHaveBeenCalled();
  }
};

/** A click in a cell that owns its clicks (the menu cell) does not open the row; a click elsewhere does. */
export const interactionOpen: Story = {
  args: {
    children: (
      <>
        <GridCell width="fill" title="Item drawer">
          Item drawer
        </GridCell>
        <GridCell width="menu" ownsClicks data-testid="menu-cell">
          ⋮
        </GridCell>
      </>
    )
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('menu-cell'));
    await expect(args.onOpen).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByTitle('Item drawer'));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  }
};
