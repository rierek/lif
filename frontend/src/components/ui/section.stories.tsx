import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Section } from './section';
import { Text } from './text';

const meta = {
  title: 'Molecules/Section',
  component: Section,
  parameters: { layout: 'padded' },
  argTypes: { level: { control: 'radio', options: ['part', 'view', 'section', 'group'] } },
  args: { title: 'Attachments', children: <Text variant="body">Story-only sample content.</Text> }
} satisfies Meta<typeof Section>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A small uppercase heading names the section; the content follows. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Attachments' })).toContainElement(canvas.getByRole('heading', { level: 3, name: 'Attachments' }));
  }
};

/** A count after the title (the children of an item). */
export const varCount: Story = {
  args: { title: 'Children', count: 3 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { name: /^Children\s*\(3\)$/ })).toBeVisible();
  }
};

/** A group inside a section (Blocked by in Dependencies): an `h4` in the meta role. */
export const varGroup: Story = {
  args: { title: 'Blocked by', level: 'group' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 4, name: 'Blocked by' })).toBeVisible();
  }
};

/** A part of a page above its sections (Errors on Problems): an `h2` in the title role. */
export const varPart: Story = {
  args: { title: 'Errors', level: 'part' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: 'Errors' })).toBeVisible();
  }
};
