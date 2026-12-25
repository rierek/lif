import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { LaneMenu } from './lane-menu';

const options = [
  { key: 'e1', label: 'Board view', count: 21 },
  { key: 'e2', label: 'Roadmap phases', count: 14 },
  { key: 'none', label: 'No epic', count: 6 }
];

const meta = {
  title: 'Molecules/LaneMenu',
  component: LaneMenu,
  parameters: { layout: 'padded' },
  args: { options, picked: [], onPick: fn() }
} satisfies Meta<typeof LaneMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Closes the menu and waits until it has gone, with the focus guards it brought. */
const close = async () => {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};

/** All lanes: "All lanes" is checked, no lane is; the first pick shows that lane alone. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Lanes: 3 of 3' }));
    await expect(await screen.findByRole('menuitemcheckbox', { name: 'All lanes' })).toBeChecked();
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Roadmap phases (14)' }));
    await expect(args.onPick).toHaveBeenCalledWith(['e2']);
    await close();
  }
};

/** A project with many lanes: the menu scrolls. */
export const varManyLanes: Story = {
  args: { options: Array.from({ length: 40 }, (_, i) => ({ key: `e${i}`, label: `Epic number ${i + 1}`, count: i })) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Lanes: 40 of 40' }));
    await expect(await screen.findAllByRole('menuitemcheckbox')).toHaveLength(41);
    await close();
  }
};

/** On a phone the icon carries the name. */
export const varPhone: Story = {
  args: { phone: true },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Lanes: 3 of 3' })).toHaveTextContent('');
  }
};

/** Two picked lanes: a further pick adds one, "All lanes" drops them. */
export const stateTwoPicked: Story = {
  args: { picked: ['e1', 'e2'] },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Lanes: 2 of 3' }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'No epic (6)' }));
    await expect(args.onPick).toHaveBeenLastCalledWith(['e1', 'e2', 'none']);
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'All lanes' }));
    await expect(args.onPick).toHaveBeenLastCalledWith([]);
    await close();
  }
};
