import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { NavigationColumn } from './navigation-column';

const meta = {
  title: 'Layouts/NavigationColumn',
  component: NavigationColumn,
  parameters: { layout: 'padded' },
  // Story-only sample content: the Sidebar passes the real brand, rows and foot.
  args: { collapsed: false, brand: 'lif', children: 'Rows', foot: 'Foot' },
  decorators: [
    (Story) => (
      <div className="grid h-72 w-fit border border-border bg-shell">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof NavigationColumn>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Expanded: 224 px, the brand over the icon column, the rows below, the foot at the bottom. */
export const Default: Story = {
  args: { 'data-testid': 'column' },
  play: async ({ canvasElement }) => {
    const column = within(canvasElement).getByTestId('column');
    await expect(Math.round(column.getBoundingClientRect().width)).toBe(224);
    await expect(column).toHaveAttribute('data-collapsed', 'false');
  }
};

/** Collapsed: 56 px, the same padding and the same icon column. */
export const stateCollapsed: Story = {
  args: { collapsed: true, 'data-testid': 'column' },
  play: async ({ canvasElement }) => {
    const column = within(canvasElement).getByTestId('column');
    await expect(Math.round(column.getBoundingClientRect().width)).toBe(56);
    await expect(column).toHaveAttribute('data-collapsed', 'true');
  }
};
