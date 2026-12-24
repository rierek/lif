import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { PaletteStage } from './command-palette-drafts';

const meta = {
  title: 'Drafts/CommandPalette',
  // The navigation links of the shell need a router.
  parameters: { layout: 'fullscreen', router: { url: '/items' } },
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
const phone = { globals: { viewport: { value: 'phone' } } };

// 1. The entry in the header.

/** A small framed button with a magnifier and the word "Find". */
export const BoxPlain: Story = { render: () => <PaletteStage box="plain" /> };
/** A: a box as wide as a search field, at the left. */
export const BoxA: Story = { render: () => <PaletteStage box="left" /> };
/** B: the box wider and in the middle of the bar. */
export const BoxB: Story = { render: () => <PaletteStage box="middle" /> };

// 2. Where the list opens.

/** A window in the middle of the screen. */
export const PlacePlain: Story = { render: () => <PaletteStage place="centre" open /> };
/** A: a fixed height near the top, the page dimmed. */
export const PlaceA: Story = { render: () => <PaletteStage place="third" open /> };
/** B: directly under the box, the page not dimmed. */
export const PlaceB: Story = { render: () => <PaletteStage place="below" open /> };

// 3. The phone.

/** A magnifier beside the settings. */
export const PhonePlain: Story = { ...phone, render: () => <PaletteStage phone entry="icon" /> };
/** A: the box with its words in the bar, which stays on scroll. */
export const PhoneA: Story = { ...phone, render: () => <PaletteStage phone entry="box" /> };
/** B: "Find" in the bar at the bottom. */
export const PhoneB: Story = { ...phone, render: () => <PaletteStage phone entry="bottom" /> };

// 4. The order of the groups.

/** Items first, actions below them. */
export const OrderPlain: Story = { render: () => <PaletteStage order="items" open text="status" /> };
/** A: actions, then views, then items. */
export const OrderA: Story = { render: () => <PaletteStage order="actions" open text="status" /> };
/** B: one list, sorted by best match. */
export const OrderB: Story = { render: () => <PaletteStage order="mixed" open text="status" /> };
export const OrderPlainPhone: Story = { ...phone, render: () => <PaletteStage phone order="items" open text="status" /> };
export const OrderAPhone: Story = { ...phone, render: () => <PaletteStage phone order="actions" open text="status" /> };
export const OrderBPhone: Story = { ...phone, render: () => <PaletteStage phone order="mixed" open text="status" /> };

// 5. An action that is not possible now.

/** The reason on a second line. */
export const OffPlain: Story = { render: () => <PaletteStage off="second" open /> };
/** A: the reason at the end of the same line. */
export const OffA: Story = { render: () => <PaletteStage off="inline" open /> };
/** B: the actions that are off folded into one line. */
export const OffB: Story = { render: () => <PaletteStage off="folded" open /> };
export const OffPlainPhone: Story = { ...phone, render: () => <PaletteStage phone off="second" open /> };
export const OffAPhone: Story = { ...phone, render: () => <PaletteStage phone off="inline" open /> };
export const OffBPhone: Story = { ...phone, render: () => <PaletteStage phone off="folded" open /> };
/** The connection is stale: one line for all rows that write. */
export const OffStale: Story = { render: () => <PaletteStage open stale /> };

// Proposal: the recommended variants together.

/** Closed; open it from the box in the header. */
export const Proposal: Story = { render: () => <PaletteStage /> };
export const ProposalPhone: Story = { ...phone, render: () => <PaletteStage phone /> };
export const ProposalStep: Story = { render: () => <PaletteStage open step="status" /> };
export const ProposalRefused: Story = { render: () => <PaletteStage open step="status" refused refuses /> };
export const ProposalTags: Story = { render: () => <PaletteStage open step="tags" /> };
export const ProposalSelection: Story = { render: () => <PaletteStage open selection /> };
export const ProposalSearching: Story = { render: () => <PaletteStage open text="rate" search="searching" /> };
export const ProposalNoHit: Story = { render: () => <PaletteStage open text="xyz" /> };
export const ProposalNoAnswer: Story = { render: () => <PaletteStage open text="rate" search="silent" /> };

/** The round trip: open from the box, move over a row that is off, choose a status, Undo, and the focus back on the box. */
export const interactionRoundTrip: Story = {
  render: () => <PaletteStage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = await canvas.findByRole('button', { name: /Find an item or action/ });
    await userEvent.click(box);
    // A step brings a new list and field: look the field up each time.
    const field = () => canvas.getByRole('combobox', { name: 'Find an item or action' });
    await waitFor(() => expect(field()).toHaveFocus());
    const active = () => canvasElement.ownerDocument.getElementById(field().getAttribute('aria-activedescendant') ?? '');
    // The first row that can run is active; the row above it is off and can still be reached.
    await waitFor(() => expect(active()).toHaveTextContent('Set status…'));
    await userEvent.keyboard('{ArrowUp}');
    await expect(active()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(active()).toHaveTextContent(items.find((row) => row.id === 'demo-t007')!.status));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByText(/^Set status of “.+” to /)).toBeVisible();
    await waitFor(() => expect(box).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(canvas.getByText(/^Restored /)).toBeVisible();
  }
};

/** Typing: actions before items; no hit offers a new item; Escape in a step goes back, then closes. */
export const interactionFind: Story = {
  render: () => <PaletteStage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = await canvas.findByRole('button', { name: /Find an item or action/ });
    box.focus();
    await userEvent.keyboard('s');
    const field = await canvas.findByRole('combobox', { name: 'Find an item or action' });
    await expect(field).toHaveValue('s');
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.type(field, 'tatus');
    const groups = canvas.getAllByRole('group').map((group) => group.getAttribute('aria-labelledby'));
    const names = groups.map((id) => canvasElement.ownerDocument.getElementById(id!)?.textContent);
    await expect(names).toEqual(['Actions', 'Items']);
    await userEvent.clear(field);
    await userEvent.type(field, 'xyz');
    await expect(canvas.getByText('Nothing matches “xyz”.')).toBeVisible();
    await userEvent.clear(field);
    await userEvent.type(field, 'set type{Enter}');
    await expect(await canvas.findByRole('button', { name: 'Back from Set type' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('combobox', { name: 'Find an item or action' })).toHaveValue('set type');
    await waitFor(() => expect(canvas.getByRole('combobox', { name: 'Find an item or action' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
  }
};
