import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { buildModel, flatten } from '@/lib/roadmap';
import { useFold } from '@/lib/use-fold';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow as sampleWorkflow } from '@/testing/items';
import { ItemRoadmap } from './item-roadmap';

const workflow = buildWorkflow(sampleWorkflow);
const model = buildModel(items, workflow);
// The feature with tasks under it starts open too, so the stories have leaves to open.
const initial = new Set([...model.expanded, 'demo-f004']);

/** Folds rows and keeps the open item, as the roadmap page does. */
function Stateful({ onOpenItem }: { onOpenItem: (id: string) => void }) {
  const folds = useFold(initial, false);
  const [selected, setSelected] = useState<string | null>(null);
  const rows = useMemo(() => flatten(model, workflow, { filtering: false, matched: new Set(), hideDone: false, fold: true, unfold: new Set(), sort: [] }, folds.expanded), [folds.expanded]);
  return (
    <ItemRoadmap
      rows={rows}
      selected={selected}
      locked={false}
      onToggle={(row, open) => folds.setOpen(row.key, open)}
      onOpenItem={(id) => {
        setSelected(id);
        onOpenItem(id);
      }}
      onEscape={() => false}
      onHelp={fn()}
    />
  );
}

const meta = {
  title: 'Organisms/ItemRoadmap',
  component: ItemRoadmap,
  parameters: { layout: 'padded' },
  args: { rows: [], selected: null, locked: false, onToggle: fn(), onOpenItem: fn(), onEscape: fn(), onHelp: fn() },
  render: function Render(args) {
    return <Stateful onOpenItem={args.onOpenItem} />;
  }
} satisfies Meta<typeof ItemRoadmap>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The sample lines: the active one open with its first active epic; a top row heads each section. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid', { name: 'Roadmap' });
    const rows = within(grid).getAllByRole('row').filter((r) => r.hasAttribute('data-key'));
    await expect(rows[0]).toHaveAttribute('aria-level', '1');
    await expect(rows[0]).toHaveAttribute('aria-expanded', 'true');
    await expect(rows[0]).toHaveAttribute('aria-posinset', '1');
    await expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
  }
};

/** The keys move the cursor and fold: j moves down, h folds the open row, l unfolds it again. */
export const interactionKeys: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid');
    const first = within(grid).getAllByRole('row').find((r) => r.hasAttribute('data-key'))!;
    first.focus();
    await userEvent.keyboard('j');
    await expect(document.activeElement).not.toBe(first);
    await userEvent.keyboard('k');
    await expect(document.activeElement).toBe(first);
    await userEvent.keyboard('h');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('l');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
  }
};

/** Enter on a leaf opens it; on a container it folds. */
export const interactionOpen: Story = {
  play: async ({ args, canvasElement }) => {
    const grid = within(canvasElement).getByRole('treegrid');
    const leaf = within(grid).getAllByRole('row').find((r) => r.hasAttribute('data-key') && !r.hasAttribute('aria-expanded') && r.dataset.testid === 'item-row')!;
    leaf.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpenItem).toHaveBeenCalledWith(leaf.dataset.key);
  }
};
