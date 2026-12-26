import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { workflow } from '@/testing/items';
import { StatusLabel } from './status-label';

// The names come from the sample workflow, so the stories name no workflow value themselves.
const names = workflow.statuses.map((e) => e.name);
const first = names[0]!;

const meta = {
  title: 'Molecules/StatusLabel',
  component: StatusLabel,
  parameters: { layout: 'padded' },
  argTypes: { status: { control: 'radio', options: names }, size: { control: 'radio', options: ['default', 'large'] } },
  args: { status: first, dim: false }
} satisfies Meta<typeof StatusLabel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One status of the sample workflow. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: first })).toBeInTheDocument();
  }
};

/** Every configured status, then one the configuration lacks. */
export const varAll: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-2">
      {[...names, 'unconfigured'].map((name) => (
        <li key={name} className="flex items-center gap-2 text-sm text-text">
          <StatusLabel {...args} status={name} />
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const shown = canvasElement.querySelectorAll('[data-known]');
    await expect(shown).toHaveLength(names.length + 1);
    await expect(shown[shown.length - 1]).toHaveAttribute('data-known', 'false');
  }
};

/** A cell without room for the name: the glyph alone, which the status names. */
export const varGlyphOnly: Story = {
  args: { glyphOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img', { name: first })).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-slot=status-name]')).toBeNull();
  }
};

/** Done or context rows: it recedes by colour, never by opacity. */
export const stateDim: Story = {
  args: { dim: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.text-text-dim')).not.toBeNull();
  }
};
