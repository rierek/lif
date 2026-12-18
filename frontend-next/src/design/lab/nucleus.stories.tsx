import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleHelp, List, ListTree, Settings } from 'lucide-react';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { expect, within } from 'storybook/test';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { findColumns } from '@/components/find/find-columns';
import { FindBar } from '@/components/find/find-bar';
import { StatusGlyph } from '@/components/item/status-glyph';
import { TypeIcon } from '@/components/item/type-icon';
import { TreeRow } from '@/components/tree/tree-row';
import { IconButton } from '@/components/ui/icon-button';
import { IdText } from '@/components/ui/id-text';
import { ProgressBar } from '@/components/ui/progress-bar';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';

/** The open choices. The first option of each axis is the incumbent: it has no value block in `src/styles/lab.css`. */
const AXES = {
  palette: ['fek-blue', 'catppuccin'],
  font: ['geist', 'inter'],
  density: ['regular', 'compact'],
  motion: ['standard', 'calm'],
  pointer: ['auto', 'coarse']
} as const;

type Axis = keyof typeof AXES;
/** The axes that `Compare` can lay side by side; the pointer is a property of the device, so it stays out. */
type CompareAxis = Exclude<Axis, 'pointer'>;
const AXIS_NAMES = Object.keys(AXES) as Axis[];

interface NucleusArgs {
  /** The colour set. */
  palette: (typeof AXES.palette)[number];
  /** The typeface. */
  font: (typeof AXES.font)[number];
  /** How much space rows and controls take. */
  density: (typeof AXES.density)[number];
  /** How fast things move. */
  motion: (typeof AXES.motion)[number];
  /** Finger-sized targets on a desktop screen. */
  pointer: (typeof AXES.pointer)[number];
  /** `Compare` only: the axis shown side by side. */
  axis?: CompareAxis;
}

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);
const archive = new Set(wf.statuses.filter((status) => status.archive).map((status) => status.name));
const noop = () => {};

/** The sample items in tree order, each with its depth and, for a container, the progress of its children. */
function flatten(parentId: string | null, depth: number): { row: (typeof items)[number]; depth: number; progress?: { done: number; total: number } }[] {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((row) => {
      const children = items.filter((item) => item.parentId === row.id);
      const progress = children.length ? { done: children.filter((child) => archive.has(child.status)).length, total: children.length } : undefined;
      return [{ row, depth, progress }, ...flatten(row.id, depth + 1)];
    });
}
const tree = flatten(null, 0);
const CURRENT = 'demo-f004';

/** The end of the bar: a view switch, then settings and help. */
function Tools() {
  const [view, setView] = useState<'list' | 'tree'>('tree');
  return (
    <>
      <div role="group" aria-label="View" className="inline-flex">
        <IconButton label="List" pressed={view === 'list'} onClick={() => setView('list')}>
          <List aria-hidden className="size-4" />
        </IconButton>
        <IconButton label="Tree" pressed={view === 'tree'} onClick={() => setView('tree')}>
          <ListTree aria-hidden className="size-4" />
        </IconButton>
      </div>
      <IconButton label="Settings">
        <Settings aria-hidden className="size-4" />
      </IconButton>
      <IconButton label="Help">
        <CircleHelp aria-hidden className="size-4" />
      </IconButton>
    </>
  );
}

function Find() {
  const [state, setState] = useState<DataViewState>(EMPTY_STATE);
  return <FindBar compact state={state} onChange={setState} columns={columns} rows={items} total={items.length} scopeLabel={undefined} error={undefined} after={<Tools />} />;
}

/** A realistic roadmap slice: the bar, the tree grid and a strip of the atoms. */
function Slice() {
  return (
    <div className="flex flex-col gap-3">
      <Find />
      <div role="treegrid" aria-label="Roadmap">
        {tree.map(({ row, depth, progress }) => (
          <TreeRow key={row.id} row={row} depth={depth} progress={progress} expanded={progress ? true : undefined} onToggle={progress ? noop : undefined} current={row.id === CURRENT} onOpen={noop} />
        ))}
      </div>
      <div data-slot="atoms" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2">
          {wf.types.map((type) => (
            <TypeIcon key={type.name} type={type.name} />
          ))}
        </span>
        <span className="flex items-center gap-2">
          {wf.statuses.map((status) => (
            <StatusGlyph key={status.name} status={status.name} />
          ))}
        </span>
        <IdText id="demo-t007" />
        <ProgressBar done={2} total={3} label="Sample progress" />
        <IconButton label="Settings">
          <Settings aria-hidden className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}

/** Sets the choice on <html> while the story is mounted and removes it on unmount, so no other story sees it. */
function RootChoice({ choice, children }: { choice: Record<Axis, string>; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const axis of AXIS_NAMES) root.dataset[axis] = choice[axis];
    return () => {
      for (const axis of AXIS_NAMES) delete root.dataset[axis];
    };
  }, [choice]);
  return children;
}

const meta: Meta<NucleusArgs> = {
  title: 'Lab/Nucleus',
  parameters: { layout: 'padded' },
  // The incumbent of each axis: the URL lists only the choices that differ.
  args: { palette: 'fek-blue', font: 'geist', density: 'regular', motion: 'standard', pointer: 'auto' },
  argTypes: {
    palette: { control: 'inline-radio', options: AXES.palette },
    font: { control: 'inline-radio', options: AXES.font },
    density: { control: 'inline-radio', options: AXES.density },
    motion: { control: 'inline-radio', options: AXES.motion },
    pointer: { control: 'inline-radio', options: AXES.pointer },
    axis: { control: 'inline-radio', options: ['palette', 'font', 'density', 'motion'] satisfies CompareAxis[] }
  }
};
export default meta;

type Story = StoryObj<NucleusArgs>;

/**
 * The owner's choice: set the five axes in Controls, then send the URL or a screenshot. The choice line under the slice carries
 * the choice. Light or dark is the Theme switch of the toolbar.
 */
export const Pick: Story = {
  argTypes: { axis: { table: { disable: true } } },
  render: ({ palette, font, density, motion, pointer }) => {
    const choice = { palette, font, density, motion, pointer };
    return (
      <RootChoice choice={choice}>
        <div className="flex max-w-4xl flex-col gap-4">
          <Slice />
          <p data-slot="choice" className="text-sm text-text-muted">
            {AXIS_NAMES.map((axis) => `${axis}=${choice[axis]}`).join(' · ')}
          </p>
        </div>
      </RootChoice>
    );
  },
  play: async ({ canvasElement, args }) => {
    const root = document.documentElement;
    for (const axis of AXIS_NAMES) await expect(root.getAttribute(`data-${axis}`)).toBe(args[axis]);
    await expect(canvasElement.querySelector('[data-slot="choice"]')).toHaveTextContent(`palette=${args.palette} · font=${args.font} · density=${args.density} · motion=${args.motion} · pointer=${args.pointer}`);
    await expect(within(canvasElement).getAllByRole('row').length).toBe(tree.length);
  }
};

/**
 * One axis, every option side by side on the same slice. Each column sets the choice on its own wrapper.
 * `Pick` decides: in a column the shadcn alias tokens still follow the palette of the page.
 */
export const Compare: Story = {
  args: { axis: 'palette' },
  argTypes: Object.fromEntries(AXIS_NAMES.map((axis) => [axis, { table: { disable: true } }])),
  render: ({ axis = 'palette' }) => (
    <div className="grid gap-4 xl:grid-cols-2">
      {AXES[axis].map((option) => (
        <section key={option} {...{ [`data-${axis}`]: option }} data-slot="column" className="flex flex-col gap-3 rounded-md bg-canvas p-4 text-text">
          <h2 className="text-sm font-semibold">
            {axis}={option}
          </h2>
          <Slice />
        </section>
      ))}
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const axis = args.axis ?? 'palette';
    const columns = canvasElement.querySelectorAll('[data-slot="column"]');
    await expect(columns).toHaveLength(AXES[axis].length);
    AXES[axis].forEach((option, index) => expect(columns[index]).toHaveAttribute(`data-${axis}`, option));
    // Compare never touches <html>.
    await expect(document.documentElement.getAttribute(`data-${axis}`)).toBeNull();
  }
};
