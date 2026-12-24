import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { EditStage } from './edit-form-drafts';

const meta = {
  title: 'Drafts/EditForm',
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'desktop' } },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;
// The phone stage is the whole 390 px viewport.
const phone = { parameters: { layout: 'fullscreen' }, globals: { viewport: { value: 'phone' } } };

/** Today: the form opens beside the list and has no description. */
export const ListToday: Story = { render: () => <EditStage today /> };

/** A: the item takes the whole width at once. */
export const ListA: Story = { render: () => <EditStage opens="full" /> };

/** B: the form opens beside the list and widens on a click into the text. */
export const ListB: Story = { render: () => <EditStage opens="onText" /> };

/** C: the form stays beside the list. */
export const ListC: Story = { render: () => <EditStage opens="beside" /> };

/** Today: the form has no extra keys. */
export const KeysToday: Story = { render: (_, { viewMode }) => <EditStage today editing held={viewMode === 'docs'} /> };

/** A: the extra keys stand with the fields, under Parent. */
export const KeysA: Story = { render: () => <EditStage editing keys="side" /> };

/** B: the extra keys stand under the text. */
export const KeysB: Story = { render: () => <EditStage editing keys="under" /> };

/** C: the extra keys are folded to one line under Parent. */
export const KeysC: Story = { render: () => <EditStage editing keys="folded" /> };

/** Today on a phone: the form has no description. */
export const PhoneToday: Story = { ...phone, render: (_, { viewMode }) => <EditStage phone today editing held={viewMode === 'docs'} /> };

/** A: the text box stands at the end of the form. */
export const PhoneA: Story = { ...phone, render: () => <EditStage phone editing /> };

/** B: the text has its own page over the whole screen. */
export const PhoneB: Story = { ...phone, render: () => <EditStage phone editing description="page" /> };

/** The round trip of question 1: pencil, write, Save, and the list is back with the new title. */
export const interactionRoundTrip: Story = {
  render: () => <EditStage opens="full" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('grid', { name: 'Items' });
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit item' }));
    await waitFor(() => expect(list).not.toBeVisible());
    const title = canvas.getByRole('textbox', { name: 'Title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'A wider drawer');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(list).toBeVisible());
    await expect(within(list).getByText('A wider drawer')).toBeVisible();
  }
};

/** Phone B: Done on the text page keeps what was typed. */
export const interactionPhonePage: Story = {
  ...phone,
  render: () => <EditStage phone editing description="page" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Open the text' }));
    await userEvent.type(canvas.getByRole('textbox', { name: 'Description' }), ' More.');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('Not saved');
  }
};
