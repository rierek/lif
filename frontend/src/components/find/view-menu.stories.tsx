import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { boardStatus } from '@/testing/board';
import { columnsOf, ViewMenu } from './view-menu';

const statuses = [boardStatus.draft, boardStatus.todo, boardStatus.progress].map((name) => ({ id: name, title: name }));
const onShow = fn();
const onReset = fn();
const onChange = fn();
/** The columns of a Board with one status hidden. */
const columns = columnsOf(statuses, (id) => id !== boardStatus.todo, () => undefined, onShow, onReset);

const meta = {
  title: 'Molecules/ViewMenu',
  component: ViewMenu,
  parameters: { layout: 'padded' },
  args: { view: { value: 'board', onChange }, columns, options: [{ label: 'Show containers', checked: false, onChange: fn() }] }
} satisfies Meta<typeof ViewMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

const open = async (canvasElement: HTMLElement, name: string) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name }));
  // The popup's code loads with the first use.
  await screen.findByRole('menu', {}, { timeout: 10000 });
};
/** Closes the menus and waits until they have gone, with the focus guards they brought. */
const close = async () => {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};

/** The Board: the views, "Columns 2 of 3" with its checks, and its option. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'View: Board');
    await expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual(['List', 'Roadmap', 'Board']);
    await expect(screen.getByRole('menuitemcheckbox', { name: 'Show containers' })).not.toBeChecked();
    await userEvent.click(screen.getByRole('menuitem', { name: /^Columns/ }));
    await expect(screen.getByRole('menuitem', { name: /^Columns/ })).toHaveTextContent('Columns2 of 3');
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: boardStatus.todo }));
    await expect(onShow).toHaveBeenCalledWith(boardStatus.todo, true);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Reset columns' }));
    await expect(onReset).toHaveBeenCalled();
    await expect(screen.getByRole('menuitemcheckbox', { name: boardStatus.todo })).toBeInTheDocument();
    // The first Escape leaves the columns, the second the menu.
    await userEvent.keyboard('{Escape}');
    await close();
  }
};

/** The Roadmap: the views and its options, no columns. */
export const varRoadmap: Story = {
  args: { view: { value: 'roadmap', onChange }, columns: undefined, options: ['Hide done', 'Fold completed runs', 'Progress'].map((label) => ({ label, checked: label !== 'Hide done', onChange: fn() })), actions: ['Expand all', 'Collapse all'].map((label) => ({ label, run: fn() })) },
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'View: Roadmap');
    await expect(screen.getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual(['Hide done', 'Fold completed runs', 'Progress']);
    await expect(screen.queryByRole('menuitem', { name: /^Columns/ })).toBeNull();
    await expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Expand all', 'Collapse all']);
    await close();
  }
};

/** The Archive has one view: the button reads "Columns" and opens the checks. */
export const varArchive: Story = {
  args: { view: undefined, options: undefined },
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'Columns');
    await expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(3);
    await expect(screen.queryByRole('menuitemradio')).toBeNull();
    await close();
  }
};

/** "2 of 3 columns" beside the view button opens the checks directly. */
export const varHidden: Story = {
  args: { count: true },
  play: async ({ canvasElement }) => {
    await open(canvasElement, '2 of 3 columns');
    await expect(screen.getByRole('menuitemcheckbox', { name: boardStatus.todo })).not.toBeChecked();
    await expect(screen.queryByRole('menuitemradio')).toBeNull();
    await close();
  }
};

/** A Status filter takes a column out, and one column is left: neither check can change, each says why. */
export const stateOff: Story = {
  args: { view: undefined, options: undefined, columns: columnsOf(statuses, (id) => id === boardStatus.draft, (id) => (id === boardStatus.todo ? 'Hidden by the Status filter' : undefined), onShow, undefined) },
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'Columns');
    const filtered = screen.getByRole('menuitemcheckbox', { name: boardStatus.todo });
    await expect(filtered).toHaveAttribute('aria-disabled', 'true');
    await expect(filtered).toHaveAccessibleDescription('Hidden by the Status filter');
    await expect(screen.getByRole('menuitemcheckbox', { name: boardStatus.draft })).toHaveAccessibleDescription('The last column stays.');
    await expect(screen.queryByRole('menuitem', { name: 'Reset columns' })).toBeNull();
    await close();
  }
};

/** A pick of a view closes the menu. */
export const interactionPickView: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement, 'View: Board');
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'List' }));
    await expect(onChange).toHaveBeenCalledWith('list');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
