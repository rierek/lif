import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { ExtraKeysField, type ExtraKeyUse } from './extra-keys-field';
import { extraRows, type ExtraOps } from './extra-keys-model';

const STORED = { goal: 'Fast search\nwithout a mouse', links: { docs: 'https://example.org', tickets: ['T-12'] }, retries: 3 };
const uses: readonly ExtraKeyUse[] = [
  { name: 'goal', count: 12 },
  { name: 'owner', count: 4 },
  { name: 'sprint', count: 1 }
];

/** The field with a draft of its own, as the edit form holds it. */
function Host({ rows: _rows, onChange, onRemove, onKeep, onAdd, ...props }: ComponentProps<typeof ExtraKeysField>) {
  const [ops, setOps] = useState<ExtraOps>({});
  const [added, setAdded] = useState<string[]>([]);
  const without = (key: string): ExtraOps => ({ setExtra: ops.setExtra?.filter((entry) => entry.key !== key), unsetExtra: ops.unsetExtra?.filter((name) => name !== key) });
  return (
    <div className="w-80 max-w-full">
      <ExtraKeysField
        {...props}
        rows={extraRows(STORED, ops, added)}
        onAdd={(key) => {
          onAdd(key);
          setAdded([...added, key]);
        }}
        onChange={(key, value, stored) => {
          onChange(key, value, stored);
          setOps({ ...without(key), setExtra: [...(without(key).setExtra ?? []), { key, value }] });
        }}
        onRemove={(key, stored) => {
          onRemove(key, stored);
          setAdded(added.filter((name) => name !== key));
          setOps({ ...without(key), ...(stored && { unsetExtra: [...(ops.unsetExtra ?? []), key] }) });
        }}
        onKeep={(key, stored) => {
          onKeep(key, stored);
          setOps(without(key));
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Molecules/ExtraKeysField',
  component: ExtraKeysField,
  parameters: { layout: 'padded' },
  args: { rows: extraRows(STORED, {}, []), disabled: false, onChange: fn(), onRemove: fn(), onKeep: fn(), onAdd: fn(), loadKeys: async (): Promise<readonly ExtraKeyUse[]> => uses },
  render: (args) => <Host {...args} />
} satisfies Meta<typeof ExtraKeysField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A text of two lines and a number in boxes, a map as read-only lines, and "Add key". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'goal' })).toHaveValue('Fast search\nwithout a mouse');
    await expect(canvas.getByRole('textbox', { name: 'retries' })).toHaveValue('3');
    await expect(canvas.queryByRole('textbox', { name: 'links' })).toBeNull();
    await expect(canvas.getByText('Lists and nested values are edited in the file.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add key' })).toBeVisible();
  }
};

/** The key names cannot load: the list says why. */
export const stateKeysFailed: Story = {
  args: { loadKeys: () => Promise.reject(new Error('the server is away')) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Add key' }));
    await expect(await screen.findByText('Could not load: the server is away')).toBeVisible();
    // An open list hides the rest of the page from assistive technology; the story ends closed.
    await userEvent.keyboard('{Escape}');
  }
};

/** Off: the boxes keep their text, the buttons take no press. */
export const stateOff: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'retries' })).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getByRole('button', { name: 'Add key' })).toBeDisabled();
  }
};

/** The stored values have not loaded: no rows and no "Add key" yet. */
export const stateLoading: Story = {
  render: (args) => <ExtraKeysField {...args} rows={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Loading')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Add key' })).toBeNull();
  }
};

/** Enter makes a new line and the box grows; a changed number says it is saved as text. */
export const interactionType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole('textbox', { name: 'retries' });
    const height = box.getBoundingClientRect().height;
    await userEvent.type(box, '{Enter}and more');
    await expect(box).toHaveValue('3\nand more');
    await expect(box.getBoundingClientRect().height).toBeGreaterThan(height);
    await expect(canvas.getByText('Saved as text.')).toBeVisible();
  }
};

/** ✕ keeps the row until Save, with Undo; the focus follows. */
export const interactionRemove: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove key retries' }));
    await expect(canvas.getByText('Removed when you save.')).toBeVisible();
    const undo = canvas.getByRole('button', { name: 'Keep key retries' });
    await waitFor(() => expect(undo).toHaveFocus());
    await userEvent.click(undo);
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'retries' })).toHaveFocus());
  }
};

/** "Add key" lists the keys in use that the item lacks, refuses a name that is taken or not allowed, and creates a new one. */
export const interactionAdd: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add key' }));
    const field = canvas.getByRole('combobox', { name: 'Add a key' });
    await waitFor(() => expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['ownerused on 4 items', 'sprintused on 1 item']));
    await userEvent.type(field, 'goal');
    await expect(await screen.findByText('This item already has the key goal.')).toBeVisible();
    await userEvent.clear(field);
    await userEvent.type(field, 'a b');
    await expect(await screen.findByText('Letters, digits, "_" and "-" are allowed.')).toBeVisible();
    await expect(screen.queryAllByRole('option')).toHaveLength(0);
    await userEvent.clear(field);
    await userEvent.type(field, 'due-date');
    await userEvent.click(await screen.findByRole('option', { name: 'Create key due-date' }));
    await expect(args.onAdd).toHaveBeenCalledWith('due-date');
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'due-date' })).toHaveFocus());
    await expect(canvas.getByText('A key without a value is not saved.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove key due-date' }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Add key' })).toHaveFocus());
  }
};

/** Escape closes the list, then the field; "Add key" takes the focus again. */
export const interactionEscape: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add key' }));
    await screen.findAllByRole('option');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryAllByRole('option')).toHaveLength(0));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Add key' })).toHaveFocus());
  }
};
