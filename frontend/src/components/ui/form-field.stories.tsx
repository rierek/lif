import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ComponentProps } from 'react';
import { expect, within } from 'storybook/test';
import { Button } from './button';
import { FormField } from './form-field';
import { TextField } from './text-field';

const meta = {
  title: 'Molecules/FormField',
  component: FormField,
  parameters: { layout: 'padded' },
  args: {
    label: 'Summary',
    hint: 'Added to the end of the description.',
    children: (({ id, describedBy }) => <TextField id={id} rows={3} aria-describedby={describedBy} value="" onValueChange={() => {}} />) as ComponentProps<typeof FormField>['children']
  }
} satisfies Meta<typeof FormField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A label above one field and a hint under it: the label names the field, the hint describes it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Summary' });
    await expect(field).toHaveAccessibleDescription('Added to the end of the description.');
  }
};

/** A group of controls (buttons, menus, pills): the label names the group. */
export const varGroup: Story = {
  args: {
    label: 'Parent',
    hint: undefined,
    children: (
      <>
        <Button appearance="link" size="small">
          Change
        </Button>
        <Button appearance="link" size="small">
          Remove
        </Button>
      </>
    )
  },
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole('group', { name: 'Parent' });
    await expect(within(group).getAllByRole('button')).toHaveLength(2);
  }
};
