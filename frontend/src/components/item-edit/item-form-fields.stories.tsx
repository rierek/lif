import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { DescriptionField } from './description-field';
import { ItemFormFields } from './item-form-fields';

const item = items.find((row) => row.id === 'demo-t007')!;
const parent = items.find((row) => row.id === item.parentId)!;

const meta = {
  title: 'Organisms/ItemFormFields',
  component: ItemFormFields,
  parameters: { layout: 'padded' },
  args: {
    values: item,
    parent: { id: parent.id, title: parent.title },
    parentFor: { items: item.id },
    tagOptions: ['a11y', 'design', 'release', 'web'],
    onChange: fn(),
    onCreateParent: fn(),
    description: <DescriptionField value="What the form has to do." disabled={false} onChange={fn()} onShown={fn()} onRetry={fn()} onLoad={fn()} loaded={new Set()} search={() => []} />
  },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    connection.frame(true);
    const stop = startLiveStore();
    return () => {
      stop();
      connection.lost();
    };
  }
} satisfies Meta<typeof ItemFormFields>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Title (focused, text selected), type, priority, tags, parent and the description. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const title = within(canvasElement).getByRole('textbox', { name: 'Title' });
    await waitFor(() => expect(title).toHaveFocus());
    await userEvent.type(title, '!');
    await expect(args.onChange).toHaveBeenLastCalledWith({ title: `${item.title}!` });
  }
};

/** A conflict or a paused connection: the fields keep their values and are off. */
export const stateDisabled: Story = {
  args: { disabled: 'The list may be out of date. Changes are paused.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('textbox', { name: 'Title' })).toHaveAttribute('aria-disabled', 'true');
  }
};
