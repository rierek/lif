import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { Alert } from '@/components/ui/alert';
import { ConflictBanner } from './conflict-banner';
import { CONFLICT_TEXTS } from './conflict-banner-model';
import { ItemEditForm } from './item-edit-form';

const item = items.find((row) => row.id === 'demo-t007')!;
const parent = items.find((row) => row.id === item.parentId)!;

const meta = {
  title: 'Organisms/ItemEditForm',
  component: ItemEditForm,
  parameters: { layout: 'padded' },
  args: {
    values: item,
    parent: { id: parent.id, title: parent.title },
    parentFor: { items: item.id },
    tagOptions: ['a11y', 'design', 'release', 'web'],
    onChange: fn(),
    onCreateParent: fn(),
    onSave: fn(),
    onCancel: fn(),
    onSaveStay: fn(),
    onShowMessage: fn(),
    disabled: null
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
} satisfies Meta<typeof ItemEditForm>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Title (focused, text selected), type, priority, tags, parent and the description's place; Save (filled) and Cancel at the foot. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const form = within(canvasElement).getByRole('form', { name: 'Edit item' });
    const title = within(form).getByRole('textbox', { name: 'Title' });
    await waitFor(() => expect(title).toHaveFocus());
    await userEvent.type(title, '!');
    await expect(args.onChange).toHaveBeenLastCalledWith({ title: `${item.title}!` });
    await userEvent.click(within(form).getByRole('button', { name: /^Priority: / }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'No priority' }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ priority: '' });
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalled();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalled();
  }
};

/** A wide container: title and description left, type, priority, tags and parent right. */
export const varTwoColumns: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: '64rem' }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole('textbox', { name: 'Title' }).getBoundingClientRect();
    const type = canvas.getByRole('button', { name: /^Type: / }).getBoundingClientRect();
    await expect(type.left).toBeGreaterThan(title.right);
  }
};

/** A refused save: the state line says so and links to the message above the fields. */
export const stateRefused: Story = {
  args: {
    banner: <Alert>parent is not allowed</Alert>,
    facts: { reason: null, saving: false, refused: true, dirty: true, saved: false }
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Not saved.');
    await userEvent.click(canvas.getByRole('button', { name: 'Show message' }));
    await expect(args.onShowMessage).toHaveBeenCalled();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeEnabled();
  }
};

/** A blank title: Save is off. */
export const stateTitleBlank: Story = {
  args: { values: { ...item, title: '  ' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Save' })).toBeDisabled();
  }
};

/** A conflict: the banner stands above the fields, the fields and Save are off. */
export const stateConflict: Story = {
  args: {
    disabled: 'This item changed on disk. Choose Reload or Keep mine first.',
    facts: { reason: 'conflict', saving: false, refused: false, dirty: true, saved: false },
    banner: <ConflictBanner texts={CONFLICT_TEXTS} differences={[{ key: 'title', label: 'Title', disk: 'Old title', pending: item.title }]} onReload={fn()} onShowDifferences={fn()} onKeepMine={fn()} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('conflict-banner')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(canvas.getByRole('textbox', { name: 'Title' })).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getByRole('button', { name: /^Type: / })).toHaveAttribute('aria-disabled', 'true');
  }
};

/** Mod+S saves and keeps the form; with Save off it does nothing, and the browser's save dialog stays shut either way. */
export const interactionSaveKey: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(within(canvasElement).getByRole('textbox', { name: 'Title' })).toHaveFocus());
    const key = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    await expect(key.defaultPrevented).toBe(true);
    await expect(args.onSaveStay).toHaveBeenCalledTimes(1);
    await expect(args.onSave).not.toHaveBeenCalled();
  }
};
