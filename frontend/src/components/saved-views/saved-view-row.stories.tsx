import type { Meta, StoryObj } from '@storybook/react-vite';
import { ListTodo } from 'lucide-react';
import { expect, within } from 'storybook/test';
import { STATUS_GLYPHS } from '@/lib/glyphs';
import { SavedViewRow } from './saved-view-row';

const meta = {
  title: 'Molecules/SavedViewRow',
  component: SavedViewRow,
  parameters: { layout: 'padded', router: { url: '/items' } },
  args: { search: 'f.status=in-progress&saved=in-progress', name: 'In progress', glyph: STATUS_GLYPHS.half, tone: 'peach', current: false }
} satisfies Meta<typeof SavedViewRow>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varHome: Story = { args: { home: true } };

export const varPlainList: Story = { args: { search: null, name: 'Items', glyph: ListTodo, tone: undefined } };

export const stateCurrent: Story = {
  args: { current: true },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('link', { name: 'In progress' })).toHaveAttribute('aria-current', 'page');
  }
};

export const stateLongName: Story = { args: { name: 'Release blockers of the web UI line that nobody has looked at yet', home: true } };
