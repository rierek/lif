import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Text } from '@/components/ui/text';
import { StartSection } from './start-section';

const meta = {
  title: 'Molecules/StartSection',
  component: StartSection,
  parameters: { layout: 'padded' },
  args: {
    loadingWhat: 'the ready items', title: 'Ready to start', total: 21, keys: ['demo-t010'], children: () => <Text variant="body">Story-only sample rows.</Text>, foot: { label: 'Show all 21 in the list', onClick: fn() } }
} satisfies Meta<typeof StartSection>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Heading with its count, the rows, the way to the rest. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: /^Ready to start\s*\(21\)$/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show all 21 in the list' }));
    await expect(args.foot!.onClick).toHaveBeenCalled();
  }
};

/** Before the content is known: the heading, and after a second what loads. */
export const stateLoading: Story = {
  args: { loading: true, total: undefined, foot: undefined },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading the ready items');
  }
};

/** Nothing to show: one line says so. */
export const stateEmpty: Story = {
  args: { total: 0, keys: [], empty: 'Nothing is ready to start.', children: undefined, foot: undefined }
};

/** The content could not be loaded: what failed and a way to ask again. */
export const stateError: Story = {
  args: { total: undefined, loading: true, error: 'The blocked items could not be loaded.', onRetry: fn(), foot: undefined },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent('could not be loaded');
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  }
};
