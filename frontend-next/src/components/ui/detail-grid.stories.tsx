import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { DetailGrid } from './detail-grid';

/** A sample section: a filled box with a label. */
const Box = ({ children }: { children: string }) => <div className="border border-border bg-inset px-3 py-2 text-text">{children}</div>;

const meta = {
  title: 'Layouts/DetailGrid',
  component: DetailGrid,
  parameters: { layout: 'padded' },
  args: {
    'data-testid': 'grid',
    lead: [<Box key="state">State</Box>],
    side: <Box>Properties</Box>,
    main: [<Box key="relations">Relations</Box>, <Box key="description">Description</Box>],
    foot: <Box>File</Box>
  }
} satisfies Meta<typeof DetailGrid>;
export default meta;

type Story = StoryObj<typeof meta>;

const tops = (canvas: HTMLElement) => ['State', 'Properties', 'Relations', 'Description', 'File'].map((name) => within(canvas).getByText(name).getBoundingClientRect());

/** A narrow container: one column in reading order, which is also the DOM and Tab order. */
export const Default: Story = {
  decorators: [
    (Story) => (
      <div className="w-[28rem]">
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const boxes = tops(canvasElement);
    await expect(boxes.map((b) => b.top)).toEqual([...boxes.map((b) => b.top)].sort((a, b) => a - b));
  }
};

/** A wide container: the side sections move beside the main ones, the file below the properties. */
export const varWide: Story = {
  decorators: [
    (Story) => (
      <div className="w-[72rem]">
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const [state, properties, relations, , file] = tops(canvasElement);
    await expect(properties.left).toBeGreaterThan(state.right);
    await expect(properties.top).toBe(state.top);
    await expect(relations.left).toBe(state.left);
    await expect(file.top).toBeGreaterThan(properties.bottom);
  }
};
