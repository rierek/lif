import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Disclosure } from './disclosure';
import { Text } from './text';

const long = `Story-only sample text that goes on ${'and on '.repeat(30)}to the end.`;

const meta = {
  title: 'Molecules/Disclosure',
  component: Disclosure,
  parameters: { layout: 'padded' },
  argTypes: { form: { control: 'radio', options: ['lines', 'preview'] } },
  args: { children: long },
  decorators: [
    (Story) => (
      <div className="@container w-80 text-sm">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof Disclosure>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A long value in two lines; Show more opens the rest in place. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
  }
};

/** A preview of about twelve lines that fades out; the button opens the whole elsewhere (a dialog). */
export const varPreview: Story = {
  args: {
    form: 'preview',
    openLabel: 'Read full description',
    onOpen: fn(),
    children: Array.from({ length: 30 }, (_, n) => (
      <Text key={n} variant="body" render={<p />}>
        Story-only line {n + 1}.
      </Text>
    ))
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Read full description' }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  }
};

/** A short value shows whole, with no button. */
export const stateShort: Story = {
  args: { children: 'A short value.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  }
};

/** Show more opens the rest in place and turns into Show less. */
export const interactionToggle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(canvas.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  }
};
