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

/**
 * Every configured type, then a name the configuration lacks and a dim icon. An empty colour and the unconfigured name
 * read as neutral text, a configured colour is inline, `dim` is the dim text colour alone.
 */
export const AllTypes: Story = {
  render: () => (
    <ul className="flex flex-col gap-2">
      {[...types, 'unconfigured'].map((type) => (
        <li key={type} className="flex items-center gap-2 text-sm text-text">
          <TypeIcon type={type} decorative />
          {type}
        </li>
      ))}
      <li data-dim className="flex items-center gap-2 text-sm text-text">
        <TypeIcon type={types[0]} dim decorative />
        dim
      </li>
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const icons = [...canvasElement.querySelectorAll<SVGElement>('[data-testid="type-icon"]')];
    await expect(icons).toHaveLength(types.length + 2);
    const colours = [...workflow.types.map((t) => t.color), ''];
    colours.forEach((color, i) => {
      if (color === '') {
        expect(icons[i]).toHaveClass('text-text-muted');
        expect(icons[i].style.color).toBe('');
      } else {
        expect(icons[i].style.color).not.toBe('');
      }
    });
    const dim = canvasElement.querySelector<SVGElement>('[data-dim] svg')!;
    await expect(dim).toHaveClass('text-text-dim');
    await expect(dim.style.color).toBe('');
  }
};
