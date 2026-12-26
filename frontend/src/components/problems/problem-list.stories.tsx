import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { describe } from '@/lib/problems';
import { BROKEN_LINK, CONFLICTED_FILE, finding, REDUNDANT } from '@/testing/problems';
import { ProblemList } from './problem-list';

const context = { rows: new Map(), takesNoParent: () => false, allowedParents: () => [] };
const UNKNOWN = finding({ rule: 'rule-of-a-newer-server', text: 'demo: something a newer server reports' });
const problems = [CONFLICTED_FILE, BROKEN_LINK, UNKNOWN, REDUNDANT].map((entry) => describe(entry, context));
const many = Array.from({ length: 300 }, (_, i) => describe({ ...BROKEN_LINK, value: `demo-x${i}` }, context));

const meta = {
  title: 'Organisms/ProblemList',
  component: ProblemList,
  parameters: { layout: 'padded' },
  args: {
    problems,
    nav: { href: (id: string) => `#${id}`, open: fn() },
    offOf: () => undefined,
    saving: new Set<string>(),
    onRetry: fn(),
    onFix: fn(),
    onRemoveAll: fn(),
    drawerOpen: false
  }
} satisfies Meta<typeof ProblemList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Errors before warnings, each in its group; a rule the page does not know shows the server's words under "Other". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const headings = within(canvasElement).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    await expect(headings).toEqual(['Errors', 'Warnings']);
    await expect(within(canvasElement).getByText('demo: something a newer server reports')).toBeVisible();
  }
};

/** The first report is not there yet: after a second the line says what loads. */
export const stateChecking: Story = {
  args: { problems: undefined },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading the findings');
  }
};

export const stateNoFindings: Story = {
  args: { problems: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { name: 'No problems' })).toBeVisible();
  }
};

export const stateOneFinding: Story = { args: { problems: problems.slice(1, 2) } };

/** A group of 300 shows ten and offers 100 more. */
export const stateManyFindings: Story = {
  args: { problems: many },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Show 100 more in Links' })).toBeVisible();
  }
};

export const stateCheckFailed: Story = {
  args: { problems: undefined, error: 'The server did not answer.' },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  }
};

export const stateWritesOff: Story = { args: { writesOff: 'The server refuses changes.' } };
