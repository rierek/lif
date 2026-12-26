import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { StatusLabel } from '@/components/item/status-label';
import { buildWorkflow } from '@/lib/workflow';
import { workflow } from '@/testing/items';
import { Badge } from './badge';
import { GroupLabel } from './group-label';

const wf = buildWorkflow(workflow);

const meta = {
  title: 'Molecules/GroupLabel',
  component: GroupLabel,
  parameters: { layout: 'padded' },
  args: { count: 3, children: <Badge color={wf.statuses[1].color}>{wf.statuses[1].name}</Badge> }
} satisfies Meta<typeof GroupLabel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The head of a status section of the ItemTable: the status and how many items it holds. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('3')).toBeVisible();
  }
};

/** With `expanded` the label is the fold button of its group: named by its content, `aria-expanded` says the state. */
export const varFoldButton: Story = {
  args: { expanded: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: new RegExp(`${wf.statuses[1].name}\\s*3`) });
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(button).toHaveAttribute('tabindex', '-1');
  }
};

// Only the chevron, the button's own icon, turns in an open head; the status glyph looks as in a folded one.
const onlyTheChevronTurns: Story['play'] = async ({ canvasElement }) => {
  const button = within(canvasElement).getByRole('button');
  await expect(getComputedStyle(button.querySelector(':scope > svg')!).rotate).toBe('90deg');
  await expect(getComputedStyle(within(button).getByTestId('status')).rotate).toBe('none');
};

/** An open group of done work: the check stays upright. */
export const stateOpenCompleted: Story = {
  args: { expanded: true, children: <StatusLabel status={wf.statuses.find((s) => s.archive)!.name} /> },
  play: onlyTheChevronTurns
};

/** An open group of started work: the half-full ring keeps its filled side. */
export const stateOpenInProgress: Story = {
  args: { expanded: true, children: <StatusLabel status={wf.statuses[0].name} /> },
  play: onlyTheChevronTurns
};

/** A group without rows still names its count. */
export const stateEmptyGroup: Story = {
  args: { count: 0 }
};

/** Folded: the chevron points right, the count is still there. */
export const stateFolded: Story = {
  args: { expanded: false },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(within(button).getByText('3')).toBeVisible();
  }
};
