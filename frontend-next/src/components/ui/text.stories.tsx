import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { Text } from './text';

const ROLES = ['heading', 'title', 'body', 'description', 'label', 'meta', 'id', 'code'] as const;

const meta = {
  title: 'Atoms/Text',
  component: Text,
  parameters: { layout: 'padded' },
  args: { variant: 'id', children: items[0].id },
  argTypes: {
    variant: { control: 'select', options: ROLES },
    tone: { control: 'radio', options: [undefined, 'dim', 'danger'] },
    render: { control: false }
  }
} satisfies Meta<typeof Text>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An item ID: the code font, small, quiet, never wrapped. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const id = within(canvasElement).getByText(String(args.children));
    await expect(getComputedStyle(id).fontFamily).toMatch(/mono|Menlo/i);
    await expect(id).toHaveStyle({ whiteSpace: 'nowrap', fontSize: '12px' });
  }
};

/** Every role: size, line height and weight come from the `--text-<role>` tokens, the colour from the role. */
export const Variants: Story = {
  render: () => (
    <dl className="grid grid-cols-[8rem_1fr] items-baseline gap-2">
      {ROLES.map((role) => (
        <div key={role} className="contents">
          <dt className="text-xs text-text-muted">{role}</dt>
          <dd>
            <Text variant={role} data-role={role}>
              Collect every reaction in one place
            </Text>
          </dd>
        </div>
      ))}
    </dl>
  ),
  play: async ({ canvasElement }) => {
    const role = (name: string) => canvasElement.querySelector<HTMLElement>(`[data-role="${name}"]`)!;
    await expect(role('heading')).toHaveStyle({ fontSize: '18px', fontWeight: '600' });
    await expect(role('label')).toHaveStyle({ fontSize: '14px', fontWeight: '500' });
    await expect(role('meta')).toHaveStyle({ fontSize: '12px' });
  }
};

/** A tone overrides the colour of the role: `dim` for done rows, `danger` for an error. */
export const Appearance: Story = {
  render: () => (
    <div className="flex flex-col gap-1">
      <Text variant="body">Body in its own colour</Text>
      <Text variant="body" tone="dim">
        Body, dim
      </Text>
      <Text variant="body" tone="danger">
        Body, danger
      </Text>
    </div>
  )
};

/** `render` sets the element: a heading role on an `<h2>`, a description, the quiet facts. */
export const Composition: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-1">
      <Text variant="heading" render={<h2 />}>
        {items[0].title}
      </Text>
      <Text variant="description" render={<p />}>
        A short description says what the item is for.
      </Text>
      <p className="flex gap-3">
        <Text variant="id">{items[0].id}</Text>
        <Text variant="meta">3 of 8 done</Text>
      </p>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: items[0].title })).toBeInTheDocument();
  }
};
