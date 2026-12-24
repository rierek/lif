import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from './button';
import { Form } from './form';
import { FormField } from './form-field';
import { TextField } from './text-field';

const meta = {
  title: 'Layouts/Form',
  component: Form,
  parameters: { layout: 'padded' },
  args: {
    label: 'Edit item',
    onSubmit: fn(),
    children: (
      <>
        <FormField label="Title">{({ id }) => <TextField id={id} value="Expand the drawer" onValueChange={() => {}} />}</FormField>
        <FormField label="Commit" hint="A git ref such as HEAD or a SHA.">
          {({ id, describedBy }) => <TextField id={id} aria-describedby={describedBy} value="" onValueChange={() => {}} />}
        </FormField>
      </>
    ),
    actions: (
      <>
        <Button>Cancel</Button>
        <Button type="submit" appearance="primary">
          Save
        </Button>
      </>
    )
  },
  argTypes: { edge: { control: 'radio', options: ['docked', 'edge'] } }
} satisfies Meta<typeof Form>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The fields in one column and the foot with Cancel and Save; Enter in a field or Save submits the form. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const form = within(canvasElement).getByRole('form', { name: 'Edit item' });
    await userEvent.click(within(form).getByRole('textbox', { name: 'Title' }));
    await userEvent.keyboard('{Enter}');
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await expect(args.onSubmit).toHaveBeenCalledTimes(2);
  }
};

/** Without a foot: the fields of a dialog, whose buttons stand in the dialog's footer and name the form by its `id`. */
export const varWithoutFoot: Story = {
  args: { actions: undefined, id: 'close-form' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  }
};

/** A message above the fields and a state line at the left of the foot. */
export const stateWithStatus: Story = {
  args: { message: <p className="text-sm text-text">A message about the form.</p>, status: <span className="text-sm text-text-muted">Not saved</span> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('Not saved');
  }
};
