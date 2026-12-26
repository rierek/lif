import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { priorityGlyph } from '@/lib/glyphs';
import { workflow } from '@/testing/items';
import { PriorityLabel } from './priority-label';

// The names come from the sample workflow, so the stories name no workflow value themselves.
const names = workflow.priorities.map((e) => e.name);
const first = names[0]!;

const meta = {
  title: 'Molecules/PriorityLabel',
  component: PriorityLabel,
  parameters: { layout: 'padded' },
  argTypes: { priority: { control: 'radio', options: names } },
  args: { priority: first, dim: false }
} satisfies Meta<typeof PriorityLabel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One priority of the sample workflow. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('priority')).toHaveTextContent(first);
  }
};

/** Every configured priority, then one the configuration lacks. */
export const varAll: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-2">
      {[...names, 'unconfigured'].map((name) => (
        <li key={name} className="flex items-center gap-2 text-sm text-text">
          <PriorityLabel {...args} priority={name} />
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const shown = canvasElement.querySelectorAll('[data-known]');
    await expect(shown).toHaveLength(names.length + 1);
    await expect(shown[shown.length - 1]).toHaveAttribute('data-known', 'false');
    // A priority with an icon draws it, the others show the configured text.
    for (const { name, symbol } of workflow.priorities) {
      const label = [...shown].find((el) => el.textContent?.includes(name))!;
      await expect(label.querySelector('svg') !== null).toBe(priorityGlyph(symbol ?? '') !== undefined);
    }
  }
};

/** The symbol alone, as the legend of the help dialog shows it. */
export const varSymbolOnly: Story = {
  args: { symbolOnly: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('priority')).toBeNull();
  }
};

/** Done or context rows: it recedes by colour, never by opacity. */
export const stateDim: Story = {
  args: { dim: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.text-text-dim')).not.toBeNull();
  }
};
