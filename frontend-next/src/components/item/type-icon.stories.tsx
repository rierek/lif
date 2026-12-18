import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { workflow } from '@/testing/items';
import { TypeIcon } from './type-icon';

const types = workflow.types.map((t) => t.name);

const meta = {
  title: 'Atoms/TypeIcon',
  component: TypeIcon,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { type: types[0] },
  argTypes: { type: { control: 'select', options: types } }
} satisfies Meta<typeof TypeIcon>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One icon in the colour of its type. The type name is the accessible name. */
export const Ready: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByRole('img', { name: args.type })).toBeInTheDocument();
  }
};

/** Every configured type, then a name the configuration lacks: the fallback icon in the neutral colour. */
export const AllTypes: Story = {
  render: () => (
    <ul className="flex flex-col gap-2">
      {[...types, 'unconfigured'].map((type) => (
        <li key={type} className="flex items-center gap-2 text-sm text-text">
          <TypeIcon type={type} decorative />
          {type}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-testid="type-icon"]')).toHaveLength(types.length + 1);
  }
};
