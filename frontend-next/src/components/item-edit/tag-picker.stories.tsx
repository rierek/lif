import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { TagPicker } from './tag-picker';

const meta = {
  title: 'Molecules/TagPicker',
  component: TagPicker,
  parameters: { layout: 'padded' },
  args: { tags: ['web'], options: ['a11y', 'design', 'web'], onPick: fn(), disabled: false }
} satisfies Meta<typeof TagPicker>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The tags as pills with a remove button, and Add tag; a remove emits the difference only. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Remove tag web' }));
    await expect(args.onPick).toHaveBeenCalledWith({ removeTags: ['web'] });
  }
};

/** Off: the buttons take no press. */
export const stateTagsOff: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Add tag' })).toBeDisabled();
  }
};

/** Add tag turns into a field over the store's tags (without the item's own); a pick or a new name adds it and the field stays for the next; Escape closes it. */
export const interactionAddTags: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add tag' }));
    const field = canvas.getByRole('combobox', { name: 'Add a tag' });
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.click(field);
    const options = await screen.findAllByRole('option');
    await expect(options.map((option) => option.textContent)).toEqual(['a11y', 'design']);
    await userEvent.click(options[0]!);
    await expect(args.onPick).toHaveBeenCalledWith({ addTags: ['a11y'] });
    await userEvent.keyboard('perf{Enter}');
    await expect(args.onPick).toHaveBeenCalledWith({ addTags: ['perf'] });
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: 'Add tag' })).toBeVisible();
  }
};
