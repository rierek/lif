import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { workflow } from '@/testing/items';
import { StatusGlyph } from './status-glyph';

const statuses = workflow.statuses.map((s) => s.name);

const meta = {
  title: 'Atoms/StatusGlyph',
  component: StatusGlyph,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { status: statuses[0] },
  argTypes: { status: { control: 'select', options: statuses } }
} satisfies Meta<typeof StatusGlyph>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One status as a shape in its colour. The status name is the accessible name. */
export const Ready: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(within(canvasElement).getByRole('img', { name: args.status })).toBeInTheDocument());
  }
};

/** Every configured status, then a name the configuration lacks. Open statuses follow the config order along the ladder; the first archive status is a check, the next a cross. */
export const AllStatuses: Story = {
  render: () => (
    <ul className="flex flex-col gap-2">
      {[...statuses, 'unconfigured'].map((status) => (
        <li key={status} className="flex items-center gap-2 text-sm text-text">
          <StatusGlyph status={status} />
          {status}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const shapes = [...canvasElement.querySelectorAll('[data-testid="status"]')].map((el) => el.getAttribute('data-shape'));
      expect(shapes).toEqual(['half', 'empty', 'dashed', 'check', 'cross', 'empty']);
    });
  }
};
