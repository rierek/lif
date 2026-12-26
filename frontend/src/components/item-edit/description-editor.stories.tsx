import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DescriptionEditor } from './description-editor';

const meta = {
  title: 'Molecules/DescriptionEditor',
  component: DescriptionEditor,
  parameters: { layout: 'padded' },
  args: {
    value: 'The form edits the **description** too.\n\n![diagram](https://example.org/a.png)',
    onChange: fn(),
    onLoad: fn(),
    loaded: new Set<string>(),
    describedBy: '',
    search: () => [],
    disabled: false
  }
} satisfies Meta<typeof DescriptionEditor>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Toolbar and text; a remote image waits behind a button that names its host. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Load image from example.org' }));
    await expect(args.onLoad).toHaveBeenCalled();
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Description' })).toBeVisible());
  }
};
