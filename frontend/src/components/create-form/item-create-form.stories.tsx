import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { DescriptionField } from '@/components/item-edit/description-field';
import { Alert } from '@/components/ui/alert';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items, workflow } from '@/testing/items';
import { ItemCreateForm } from './item-create-form';

const parent = items.find((row) => row.id === 'demo-t007')!.parentId!;
const parentTitle = items.find((row) => row.id === parent)!.title;
const description = (text: string) => <DescriptionField value={text} disabled={false} onChange={fn()} onShown={fn()} onRetry={fn()} onLoad={fn()} loaded={new Set()} search={() => []} />;
const calm = { connection: null, sending: false, unanswered: false, refused: false } as const;
const values = { ...workflow.createDefaults, title: 'Export the list as CSV', tags: ['web'] };
const container = workflow.types[1]!.name;

const meta = {
  title: 'Organisms/ItemCreateForm',
  component: ItemCreateForm,
  parameters: { layout: 'padded' },
  args: {
    label: 'New item',
    values,
    parent: { id: parent, title: parentTitle },
    tagOptions: ['a11y', 'design', 'release', 'web'],
    links: { stored: { blockedBy: [], blockedItems: [] }, pending: { addBlockedBy: ['demo-t007'] }, rows: new Map(items.map((row) => [row.id, row])), refusal: null },
    description: description('One row per item, in the order of the list.\n\n- [ ] columns as shown'),
    prefix: '',
    facts: calm,
    another: false,
    onAnotherChange: fn(),
    onOpenCreated: fn(),
    onChange: fn(),
    onPrefixChange: fn(),
    onSubmit: fn(),
    onCreateAgain: fn(),
    onCancel: fn(),
    onShowMessage: fn()
  },
  argTypes: { edge: { control: 'radio', options: ['docked', 'edge'] } },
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
} satisfies Meta<typeof ItemCreateForm>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A filled form: the fields of the edit form with Status, and "Create" (filled) and Cancel at the foot. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const form = within(canvasElement).getByRole('form', { name: 'New item' });
    await waitFor(() => expect(within(form).getByRole('textbox', { name: 'Title' })).toHaveFocus());
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    await expect(args.onSubmit).toHaveBeenCalled();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalled();
  }
};

/** Nothing typed yet: Create is off and the foot says what is missing. */
export const stateEmpty: Story = {
  args: { values: { ...values, title: '', tags: [] }, parent: null, links: { stored: { blockedBy: [], blockedItems: [] }, pending: {}, rows: new Map(), refusal: null }, description: description('') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Create' })).toBeDisabled();
  }
};

const REFUSED = 'prefix "rel-" is not configured: list it in lif.extra_prefixes (allowed: ["demo-"])';

/** The server refused the create: every value stays, the message above the fields and beside the field it names. */
export const stateRefused: Story = {
  args: { banner: <Alert>{REFUSED}</Alert>, prefix: 'rel-', prefixError: REFUSED, facts: { ...calm, refused: true } }
};

/** The parent cannot hold the chosen type: the value stays and the field says so. */
export const stateParentCannotHold: Story = {
  args: { values: { ...values, type: container }, parentError: `${parentTitle} cannot hold an ${container}` }
};

/** No answer: the item may exist. Only a press of "Create again" sends it once more. */
export const stateNoAnswer: Story = {
  args: {
    banner: <Alert>No answer from the server. The item may have been created: check the list before you create it again.</Alert>,
    facts: { ...calm, unanswered: true, refused: true }
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Create again' }));
    await expect(args.onCreateAgain).toHaveBeenCalled();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  }
};

/** A create is on its way: the fields and Create are off. */
export const stateSending: Story = {
  args: { facts: { ...calm, sending: true } }
};

/** After a create with "Create another" ticked: the box stays, the line names the item before, and type, priority, parent and tags are its. */
export const stateCreated: Story = {
  args: {
    another: true,
    created: { id: 'demo-n12', title: 'Export the list as CSV' },
    values: { ...values, title: '' },
    links: { stored: { blockedBy: [], blockedItems: [] }, pending: {}, rows: new Map(), refusal: null },
    description: description('')
  },
  play: async ({ canvasElement, args }) => {
    const form = within(canvasElement);
    await waitFor(() => expect(form.getByRole('textbox', { name: 'Title' })).toHaveFocus());
    await expect(canvasElement.querySelector('[aria-live="polite"]')).toHaveTextContent('Created demo-n12 “Export the list as CSV”');
    await userEvent.click(form.getByRole('button', { name: 'demo-n12' }));
    await expect(args.onOpenCreated).toHaveBeenCalled();
    const another = form.getByRole('checkbox', { name: 'Create another' });
    await expect(another).toBeChecked();
    another.focus();
    await userEvent.keyboard(' ');
    await expect(args.onAnotherChange).toHaveBeenCalledWith(false);
  }
};

/** "More" opens the ID prefix. */
export const interactionMore: Story = {
  play: async ({ canvasElement, args }) => {
    const form = within(canvasElement);
    const more = form.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    await userEvent.type(form.getByRole('textbox', { name: 'ID prefix' }), 'x');
    await expect(args.onPrefixChange).toHaveBeenCalledWith('x');
  }
};
