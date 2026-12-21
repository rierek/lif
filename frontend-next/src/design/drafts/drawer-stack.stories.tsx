import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { ExpandedStage, PhoneStage, SAMPLE, SideStage } from './drawer-stack-drafts';

// Three questions about stacked item drawers (beans-xfn3): beside the list, in the expanded view, on a phone. Each shows today's behaviour
// first. The stages have fixed sizes (desk 1408 px wide, phone 390 px) so the docs page and a viewport show the same picture.

const meta = {
  title: 'Drafts/DrawerStack',
  parameters: { layout: 'padded' },
  // The content asks the fake server for the body of each item.
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(SAMPLE);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;
const phone = { viewport: { value: 'phone' } };
// The phone stage is the whole 390 px viewport.
const fullscreen = { layout: 'fullscreen' };
// Two steps in full repeat the section names of the item content (Blocking, Description, ...) as landmarks. The build names each section
// with its item; the draft keeps the real content. Fixed in beans-syrb.
const twoSteps = { a11y: { config: { rules: [{ id: 'landmark-unique', enabled: false }] } } };

/** Today: one sheet; a relation row replaces its content. */
export const SideToday: Story = { render: () => <SideStage mode="today" /> };

/** D1: one full step, the older steps as spines at the left. */
export const SideD1: Story = { render: () => <SideStage mode="D1" /> };

/** D2: up to two full steps side by side, the older ones as spines. */
export const SideD2: Story = { parameters: twoSteps, render: () => <SideStage mode="D2" /> };

/** Today expanded: the item over the whole width, no way back. */
export const ExpandedToday: Story = { render: () => <ExpandedStage mode="today" /> };

/** F1: a path of the steps above the content; an earlier step is a link-like button. */
export const ExpandedF1: Story = { render: () => <ExpandedStage mode="F1" /> };

/** F2: the older steps as spines at the left, as in the side view. */
export const ExpandedF2: Story = { render: () => <ExpandedStage mode="F2" /> };

/** Today on a phone: the edge sheet over the list, no way back. */
export const PhoneToday: Story = { parameters: fullscreen, globals: phone, render: () => <PhoneStage mode="today" /> };

/** P1: each step the whole screen; a back button with the title of the step before. */
export const PhoneP1: Story = { parameters: fullscreen, globals: phone, render: () => <PhoneStage mode="P1" /> };

/** P2: a bottom sheet; the older steps as lines above it. */
export const PhoneP2: Story = { parameters: fullscreen, globals: phone, render: () => <PhoneStage mode="P2" /> };

const steps = (canvasElement: HTMLElement) => within(canvasElement).queryAllByTestId('step');
const spines = (canvasElement: HTMLElement) => within(canvasElement).queryAllByTestId('spine');

/** A click on a child row opens it as the next step; the open step becomes a spine; a spine goes back; Escape closes the top step. */
export const interactionSideD1: Story = {
  render: () => <SideStage mode="D1" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(spines(canvasElement)).toHaveLength(3);
    const children = await canvas.findByRole('grid', { name: 'Children' });
    await userEvent.click(within(children).getAllByRole('row')[0]);
    await waitFor(() => expect(spines(canvasElement)).toHaveLength(4));
    await userEvent.click(spines(canvasElement)[1]);
    await waitFor(() => expect(spines(canvasElement)).toHaveLength(1));
    await expect(steps(canvasElement)).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(steps(canvasElement)).toHaveLength(1));
    await expect(spines(canvasElement)).toHaveLength(0);
  }
};

/** In D2 a click in the older full step drops the step right of it; the step that was a spine before it takes that place. */
export const interactionSideD2: Story = {
  parameters: twoSteps,
  render: () => <SideStage mode="D2" />,
  play: async ({ canvasElement }) => {
    await expect(steps(canvasElement)).toHaveLength(2);
    await expect(spines(canvasElement)).toHaveLength(2);
    await userEvent.click(steps(canvasElement)[0]);
    await waitFor(() => expect(spines(canvasElement)).toHaveLength(1));
    await expect(steps(canvasElement)).toHaveLength(2);
    await expect(within(canvasElement).queryByRole('region', { name: /^Design foundations/ })).toBeNull();
  }
};

/** F1: an earlier step of the path cuts the path back to it. */
export const interactionExpandedF1: Story = {
  render: () => <ExpandedStage mode="F1" />,
  play: async ({ canvasElement }) => {
    const path = await within(canvasElement).findByRole('navigation', { name: 'Path' });
    await expect(within(path).getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(within(path).getAllByRole('button')[1]);
    await waitFor(() => expect(within(within(canvasElement).getByRole('navigation', { name: 'Path' })).getAllByRole('listitem')).toHaveLength(1));
  }
};

/** P1: the back button shows the title of the step before and goes back one step. */
export const interactionPhoneP1: Story = {
  parameters: fullscreen,
  globals: phone,
  render: () => <PhoneStage mode="P1" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /^Back to Group the facets/ }));
    await expect(await canvas.findByRole('region', { name: /^Group the facets/ })).toBeVisible();
  }
};

/** P2: a line above the sheet goes back to that step. */
export const interactionPhoneP2: Story = {
  parameters: fullscreen,
  globals: phone,
  render: () => <PhoneStage mode="P2" />,
  play: async ({ canvasElement }) => {
    const strips = within(canvasElement).getAllByTestId('strip');
    await expect(strips).toHaveLength(3);
    await userEvent.click(strips[2]);
    await waitFor(() => expect(within(canvasElement).getAllByTestId('strip')).toHaveLength(2));
  }
};
