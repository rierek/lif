import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { expect, waitFor, within } from 'storybook/test';
import { buildWorkflow, useWorkflow } from '@/lib/workflow';
import { customType, workflow as sampleWorkflow } from '@/testing/items';
import { Icon } from './icon';

const meta = {
  title: 'Atoms/Icon',
  component: Icon,
  parameters: { layout: 'padded' },
  args: { glyph: Settings, label: 'Settings', size: 'default', dim: false },
  argTypes: { glyph: { control: false }, size: { control: 'radio', options: ['default', 'small', 'large'] } }
} satisfies Meta<typeof Icon>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One glyph. With a label it is an image with that name. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: 'Settings' })).toBeInTheDocument();
  }
};

// A project that adds its own type: lif knows no glyph for its name.
const custom = buildWorkflow({ ...sampleWorkflow, types: [...sampleWorkflow.types, customType] }).type(customType.name);

/** The workflow glyphs: every configured type, a custom type, then every configured status, then a status the configuration lacks. */
function Glyphs() {
  const workflow = useWorkflow();
  const entries = [...[...workflow.types, custom].map((e) => ['type', e] as const), ...[...workflow.statuses, workflow.status('unconfigured')].map((e) => ['status', e] as const)];
  return (
    <ul className="flex flex-col gap-2">
      {entries.map(([kind, entry]) => (
        <li key={`${kind}-${entry.name}`} className="flex items-center gap-2 text-sm text-text">
          <Icon glyph={entry.glyph} tone={entry.color} label={entry.name} />
          {entry.name}
        </li>
      ))}
    </ul>
  );
}

/** Type glyphs come from the defaults per built-in type, a custom type shows the neutral `Shapes` in its colour, status shapes come from traits and config order (src/lib/glyphs.ts). */
export const Variants: Story = {
  render: () => <Glyphs />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('svg[data-glyph^="Status"]').length).toBeGreaterThan(1));
    const own = within(canvasElement).getByRole('img', { name: customType.name });
    await expect(own).toHaveAttribute('data-glyph', 'Shapes');
    await expect(own.style.color).not.toBe('');
    const unknown = within(canvasElement).getByRole('img', { name: 'unconfigured' });
    await expect(unknown).toHaveAttribute('data-glyph', 'StatusEmpty');
  }
};

/** Tones: a configured colour is inline, an empty colour reads as neutral text, `dim` is the dim text colour alone. */
function Tones() {
  const workflow = useWorkflow();
  return (
    <ul className="flex flex-col gap-2">
      {workflow.types.map((type) => (
        <li key={type.name} data-tone={type.color} className="flex items-center gap-2 text-sm text-text">
          <Icon glyph={type.glyph} tone={type.color} />
          {type.name}
        </li>
      ))}
      <li data-tone="" className="flex items-center gap-2 text-sm text-text">
        <Icon glyph={Settings} tone="" />
        empty colour
      </li>
      <li data-dim className="flex items-center gap-2 text-sm text-text">
        <Icon glyph={Settings} tone="peach" dim />
        dim
      </li>
    </ul>
  );
}

export const Appearance: Story = {
  render: () => <Tones />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-tone]').length).toBeGreaterThan(1));
    for (const row of canvasElement.querySelectorAll<HTMLElement>('[data-tone]')) {
      const svg = row.querySelector('svg')!;
      if (row.dataset.tone === '') {
        await expect(svg).toHaveClass('text-text-muted');
        await expect(svg.style.color).toBe('');
      } else {
        await expect(svg.style.color).not.toBe('');
      }
    }
    const dim = canvasElement.querySelector<SVGElement>('[data-dim] svg')!;
    await expect(dim).toHaveClass('text-text-dim');
    await expect(dim.style.color).toBe('');
  }
};

/** `default` is 1 rem, `small` 0.875 rem, `large` 1.25 rem. */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-2 text-text">
      <Icon glyph={Settings} label="Default" />
      <Icon glyph={Settings} label="Small" size="small" />
      <Icon glyph={Settings} label="Large" size="large" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img', { name: 'Default' }).getBoundingClientRect().width).toBe(16);
    await expect(canvas.getByRole('img', { name: 'Small' }).getBoundingClientRect().width).toBe(14);
    await expect(canvas.getByRole('img', { name: 'Large' }).getBoundingClientRect().width).toBe(20);
  }
};

/** Without a label the icon is decoration: hidden from assistive technology, the text beside it names the thing. */
export const States: Story = {
  render: () => (
    <p className="flex items-center gap-2 text-sm text-text">
      <Icon glyph={Settings} />
      Settings
    </p>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(within(canvasElement).queryByRole('img')).toBeNull();
  }
};
