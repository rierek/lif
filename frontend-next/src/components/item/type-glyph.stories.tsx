import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { workflow } from '@/testing/items';
import { TypeGlyph } from './type-glyph';

// The names come from the sample workflow, so the stories name no workflow value themselves.
const names = workflow.types.map((e) => e.name);
const first = names[0]!;

const meta = {
  title: 'Molecules/TypeGlyph',
  component: TypeGlyph,
  parameters: { layout: 'padded' },
  argTypes: { type: { control: 'radio', options: names } },
  args: { type: first, dim: false }
} satisfies Meta<typeof TypeGlyph>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One type of the sample workflow. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: first })).toBeInTheDocument();
  }
};

/** Every configured type, then one the configuration lacks. */
export const varAll: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-2">
      {[...names, 'unconfigured'].map((name) => (
        <li key={name} className="flex items-center gap-2 text-sm text-text">
          <TypeGlyph {...args} type={name} />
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

/** Done or context rows: it recedes by colour, never by opacity. */
export const stateDim: Story = {
  args: { dim: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.text-text-dim')).not.toBeNull();
  }
};
