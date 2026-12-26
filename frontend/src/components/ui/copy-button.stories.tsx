import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { CopyButton } from './copy-button';

const meta = {
  title: 'Molecules/CopyButton',
  component: CopyButton,
  parameters: { layout: 'padded' },
  argTypes: { size: { control: 'radio', options: ['default', 'small'] } },
  args: { text: 'demo-f004', what: 'the id' }
} satisfies Meta<typeof CopyButton>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The id in monospace; its name says what a click copies. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Copy the id demo-f004' });
    await expect(getComputedStyle(button.firstElementChild!).fontFamily).toMatch(/mono/i);
  }
};

/** A long ID in a short room loses the end of what stands before its last part; read or selected it stays one line. */
export const varCut: Story = {
  args: { text: 'lif-e2e-template-MkpQEj-ucwb' },
  render: (args) => (
    <div className="flex w-32">
      <CopyButton {...args} />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button');
    const head = button.querySelector('[style]')!;
    await expect(head.scrollWidth).toBeGreaterThan(head.clientWidth);
    await expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(128);
    await expect(button.innerText).toBe(args.text);
    getSelection()!.selectAllChildren(button);
    await expect(getSelection()!.toString()).toBe(args.text);
  }
};
