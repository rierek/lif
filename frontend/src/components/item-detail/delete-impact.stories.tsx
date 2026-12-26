import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { DeleteImpact, type ImpactLink } from './delete-impact';

const byId = (id: string) => items.find((row) => row.id === id)!;
const link = (kind: string, id: string): ImpactLink => ({ kind, item: { id, title: byId(id).title, type: byId(id).type } });
const gone = byId('demo-f004');

const meta = {
  title: 'Molecules/DeleteImpact',
  component: DeleteImpact,
  parameters: { layout: 'padded' },
  args: {
    title: gone.title,
    id: gone.id,
    path: `${gone.id}.md`,
    links: [link('parent', 'demo-t006'), link('parent', 'demo-b008'), link('blocking', 'demo-t013'), link('blocked_by', 'demo-f005')],
    attachments: ['drawer-layout.png', 'review-notes.md']
  }
} satisfies Meta<typeof DeleteImpact>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The item, every linking item with its link kind in words, and every attachment, as open lists. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('delete-item')).toHaveTextContent(`${gone.title}${gone.id}${gone.id}.md`);
    const links = within(canvas.getByRole('list', { name: 'Items that link to it' })).getAllByRole('listitem');
    await expect(links).toHaveLength(4);
    await expect(links[0]).toHaveTextContent('child');
    await expect(links[2]).toHaveTextContent('blocks this');
    await expect(links[3]).toHaveTextContent('blocked by this');
    await expect(canvas.getByText(/children lose their parent/)).toBeVisible();
    await expect(within(canvas.getByRole('list', { name: 'Attachments' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['drawer-layout.png', 'review-notes.md']);
  }
};

/** An item that nothing links to and without attachments names neither list. */
export const varAlone: Story = {
  args: { links: [], attachments: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('list')).toBeNull();
    await expect(canvas.queryByText(/children lose their parent/)).toBeNull();
  }
};
