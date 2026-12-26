import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { boardGroup } from '@/testing/board';
import { GroupMenu } from './group-menu';

const options = [
  { value: '', label: 'None' },
  { value: boardGroup.milestone, label: 'Milestone' },
  { value: boardGroup.epic, label: 'Epic' },
  { value: boardGroup.feature, label: 'Feature' },
  { value: 'priority', label: 'Priority' },
  { value: 'type', label: 'Type' }
];
const lanes = [
  { key: 'e1', label: 'Board view', count: 21 },
  { key: 'e2', label: 'Roadmap phases', count: 14 },
  { key: 'none', label: 'No epic', count: 6 }
];

const meta = {
  title: 'Molecules/GroupMenu',
  component: GroupMenu,
  parameters: { layout: 'padded' },
  args: { group: '', options, onGroup: fn(), onPick: fn() }
} satisfies Meta<typeof GroupMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Closes the menu and waits until it has gone, with the focus guards it brought. */
const close = async () => {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};
/** Opens the menu and waits for its popup, whose code loads with the first use. */
const open = async (canvasElement: HTMLElement, name: string) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name }));
  await screen.findByRole('menu', {}, { timeout: 10000 });
};

/** Not grouped: "Group: None", the values of "Group by" and no lanes. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await open(canvasElement, 'Group: None');
    await expect((await screen.findAllByRole('menuitemradio')).map((item) => item.textContent)).toEqual(['None', 'Milestone', 'Epic', 'Feature', 'Priority', 'Type']);
    await expect(screen.queryByRole('menuitemcheckbox')).toBeNull();
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Milestone' }));
    await expect(args.onGroup).toHaveBeenCalledWith(boardGroup.milestone);
    await close();
  }
};

/** A project with many lanes: the menu scrolls. */
export const varManyLanes: Story = {
  args: { group: boardGroup.epic, lanes: { options: Array.from({ length: 68 }, (_, i) => ({ key: `e${i}`, label: `Epic number ${i + 1}`, count: i })), picked: [] } },
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'Group: Epic');
    await expect(await screen.findAllByRole('menuitemcheckbox')).toHaveLength(69);
    await close();
  }
};

/** A name of more than 12 characters is cut; the button keeps the whole one. */
export const varLongName: Story = {
  args: { group: 'deliverable-set', options: [...options, { value: 'deliverable-set', label: 'Deliverable set' }] },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Group: Deliverable set' });
    await expect(button).toHaveTextContent('Group: Deliverable …');
  }
};

/** On a phone the icon carries the name; the chevron says it opens a menu. */
export const varPhone: Story = {
  args: { phone: true },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Group: None' })).toHaveTextContent('');
  }
};

/** Two picked lanes, named in the button: a further pick adds one, "All lanes" drops them. */
export const statePicked: Story = {
  args: { group: boardGroup.epic, lanes: { options: lanes, picked: ['e1', 'e2'] } },
  play: async ({ canvasElement, args }) => {
    await open(canvasElement, 'Group: Epic, 2 of 3');
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'No epic (6)' }));
    await expect(args.onPick).toHaveBeenLastCalledWith(['e1', 'e2', 'none']);
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'All lanes' }));
    await expect(args.onPick).toHaveBeenLastCalledWith([]);
    await close();
  }
};
