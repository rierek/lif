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
