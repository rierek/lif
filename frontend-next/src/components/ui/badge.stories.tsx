import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { useWorkflow } from '@/lib/workflow';
import { Badge } from './badge';

const meta = {
  title: 'Molecules/Badge',
  component: Badge,
  parameters: { layout: 'padded' },
  args: { children: 'peach', color: 'peach', appearance: 'plain' },
  argTypes: { appearance: { control: 'radio', options: ['plain', 'outline', 'pill', 'solid'] }, tone: { control: 'radio', options: ['warning'] } },
  render: (args) => (
    <p className="text-sm text-text">
      <Badge {...args} />
    </p>
  )
} satisfies Meta<typeof Badge>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A name led by its colour dot; the dot only supports the text. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('peach')).toBeInTheDocument();
  }
};

function Names() {
  const workflow = useWorkflow();
  return (
    <p className="flex flex-wrap gap-3 text-sm text-text">
      {[...workflow.statuses, ...workflow.types, ...workflow.priorities].map((entry, index) => (
        <Badge key={index} color={entry.color} data-entry>
          {entry.name}
        </Badge>
      ))}
    </p>
  );
}

/** Every configured status, type and priority by name, each led by its colour dot. */
export const varAllWorkflowNames: Story = {
  render: () => <Names />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-entry]').length).toBeGreaterThan(3));
  }
};

/** The outline look: a small framed label without a dot, such as Blocked. */
export const varOutline: Story = { args: { children: 'blocked', color: undefined, appearance: 'outline' } };

/** The solid look: a filled label that wants to be seen, as "Changed" beside a view's name. */
export const varSolid: Story = { args: { children: 'Changed', color: undefined, appearance: 'solid', tone: 'warning' } };

/** The pill look: a round framed tag, the one round shape of lif (DESIGN.md Shapes). */
export const varPill: Story = { args: { children: 'web', color: undefined, appearance: 'pill' } };
