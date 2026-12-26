import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DescriptionField } from './description-field';

const TEXT = '## Why\n\nThe form edits the **description** too.\n\n- [x] load\n- [ ] save';

/** The host of the story: it holds the draft, as the edit form does. */
function Field(args: ComponentProps<typeof DescriptionField>) {
  const [value, setValue] = useState(args.value);
  return (
    <DescriptionField
      {...args}
      value={value}
      onChange={(next) => {
        args.onChange(next);
        setValue(next);
      }}
    />
  );
}

const meta = {
  title: 'Molecules/DescriptionField',
  component: DescriptionField,
  render: (args) => <Field {...args} />,
  parameters: { layout: 'padded' },
  args: {
    value: TEXT,
    onChange: fn(),
    onShown: fn(),
    onRetry: fn(),
    onLoad: fn(),
    loaded: new Set<string>(),
    search: () => [{ label: 'Ship the form', detail: 'demo-t007 · todo', insert: 'demo-t007' }],
    disabled: false
  }
} satisfies Meta<typeof DescriptionField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The editor with a toolbar, and the line that counts the tasks of the text. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('toolbar')).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByRole('group', { name: 'Description' })).toHaveTextContent('Markdown · 2 tasks, 1 done');
    await expect(args.onShown).toHaveBeenCalledWith(TEXT);
  }
};

/** No text yet: the placeholder says how to start. */
export const stateEmpty: Story = {
  args: { value: '' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByText(/\[\[ links an item/)).toBeVisible(), { timeout: 5000 });
  }
};

/** The text of the item is still on its way. */
export const stateTextLoading: Story = {
  args: { value: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Loading the text')).toBeVisible();
  }
};

/** The text of the item did not load: why, and a way to ask again. */
export const stateTextFailed: Story = {
  args: { value: null, error: 'The server did not answer.' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  }
};

/** The item left the list: the text stays and can be selected, but takes no typing. */
export const stateFieldOff: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByRole('textbox', { name: 'Description' })).toBeVisible(), { timeout: 5000 });
  }
};

/** Escape in the box stays in the box: the form around it does not close. */
export const interactionEscape: Story = {
  play: async ({ canvasElement }) => {
    const heard = fn();
    document.body.addEventListener('keydown', heard);
    try {
      await waitFor(() => expect(within(canvasElement).getByRole('toolbar')).toBeVisible(), { timeout: 5000 });
      within(canvasElement).getByRole('textbox', { name: 'Description' }).focus();
      await userEvent.keyboard('{Escape}');
      await expect(heard).not.toHaveBeenCalled();
    } finally {
      document.body.removeEventListener('keydown', heard);
    }
  }
};
