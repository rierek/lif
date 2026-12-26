import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { WaveLine } from './wave-line';

const meta = {
  title: 'Molecules/WaveLine',
  component: WaveLine,
  parameters: { layout: 'padded' },
  args: {
    trail: (
      <Breadcrumb
        label="Above this item"
        nowrap
        items={[
          { id: 'demo-m001', label: 'Release 0.22', onSelect: () => {} },
          { id: 'demo-e002', label: 'Summer programme', onSelect: () => {} }
        ]}
      />
    ),
    root: (
      <Text variant="title" truncate title="Spring fair on the market square">
        Spring fair on the market square
      </Text>
    ),
    note: '4 waves · 1 redundant',
    zoom: (
      <>
        <Button icon={ZoomOut} label="Zoom out" />
        <Button icon={ZoomIn} label="Zoom in" />
      </>
    ),
    fit: <Button icon={Maximize} label="Fit" />
  }
} satisfies Meta<typeof WaveLine>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The trail, the root, the count and the three zoom buttons in one row. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Zoom in' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Release 0.22' })).toBeVisible();
  }
};

/** Long titles give way before the count and the name of the critical path, each with its ellipsis; the "/" of the trail stays. */
export const stateLongTitles: Story = {
  args: {
    trail: <Breadcrumb label="Above this item" nowrap items={[{ id: 'demo-m001', label: 'Migration of the whole member archive to the new system', onSelect: () => {} }]} />,
    root: (
      <Text variant="title" truncate title="Prepare the data export and the reconciliation for all departments">
        Prepare the data export and the reconciliation for all departments
      </Text>
    ),
    critical: true
  },
  decorators: [
    (Story) => (
      <div style={{ width: 640 }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvas }) => {
    const line = canvas.getByTestId('wave-line').getBoundingClientRect();
    const path = canvas.getByText(/Critical path$/).getBoundingClientRect();
    await expect(path.width).toBeGreaterThan(0);
    await expect(path.right).toBeLessThanOrEqual(line.right);
    // The text itself, not its box: a box a fraction of a pixel too narrow already cuts letters.
    const count = canvas.getByTitle('4 waves · 1 redundant');
    const text = document.createRange();
    text.selectNodeContents(count);
    await expect(count.parentElement!.getBoundingClientRect().width).toBeGreaterThanOrEqual(text.getBoundingClientRect().width);
    const parent = canvas.getByRole('button', { name: /^Migration/ });
    const name = parent.firstElementChild!;
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    // The button ends inside its step, so the "/" after it has its place.
    await expect(parent.getBoundingClientRect().right).toBeLessThan(parent.closest('li')!.getBoundingClientRect().right);
  }
};

/** A board without a dependency says how to draw the first, by mouse and keys or by touch. */
export const stateHint: Story = {
  args: { note: 'No dependencies yet', hint: { mouse: 'Click + on a card, or press b, to draw one.', touch: 'Tap + on a card to draw one.' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Click \+ on a card, or press b/)).toBeVisible();
    await expect(canvas.getByText(/Tap \+ on a card/)).not.toBeVisible();
  }
};

/** Below 30rem only the root and Fit stay; the row keeps its height. */
export const stateNarrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const line = within(canvasElement);
    await expect(line.getByRole('button', { name: 'Fit' })).toBeVisible();
    await expect(line.queryByRole('button', { name: 'Zoom in' })).toBeNull();
    await expect(line.queryByRole('button', { name: 'Release 0.22' })).toBeNull();
  }
};
