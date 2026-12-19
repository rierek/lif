import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { useWorkflow } from '@/lib/workflow';
import { StatusIndicator } from './status-indicator';

const meta = {
  title: 'Atoms/StatusIndicator',
  component: StatusIndicator,
  parameters: { layout: 'padded' },
  args: { tone: 'success' },
  argTypes: { tone: { control: 'radio', options: ['success', 'warning', 'info', 'danger'] } },
  render: (args) => (
    <p className="flex items-center gap-2 text-sm text-text-muted">
      <StatusIndicator {...args} />
      Live
    </p>
  )
} satisfies Meta<typeof StatusIndicator>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A dot beside a written state; the text carries the meaning, the dot only supports it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const dot = canvasElement.querySelector('span[aria-hidden]')!;
    await expect(dot).toHaveClass('bg-status-success');
  }
};

function Colours() {
  const workflow = useWorkflow();
  return (
    <ul className="flex flex-col gap-2 text-sm text-text">
      {(['success', 'warning', 'info', 'danger'] as const).map((tone) => (
        <li key={tone} className="flex items-center gap-2">
          <StatusIndicator tone={tone} />
          {tone}
        </li>
      ))}
      {workflow.priorities.map((priority) => (
        <li key={priority.name} data-workflow className="flex items-center gap-2">
          <StatusIndicator color={priority.color} />
          {priority.name}
        </li>
      ))}
    </ul>
  );
}

/** The app states take the FEK status colours; a workflow name beside it takes its configured colour. */
export const Appearance: Story = {
  render: () => <Colours />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-workflow]').length).toBeGreaterThan(0));
    for (const dot of canvasElement.querySelectorAll<HTMLElement>('[data-workflow] span')) await expect(dot.style.backgroundColor).not.toBe('');
  }
};
