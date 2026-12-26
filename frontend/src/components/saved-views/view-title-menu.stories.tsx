import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { PageHeader } from '@/components/shell/page-header';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { startWorkflowStore } from '@/lib/workflow';
import { resetViews } from '@/testing/fake-client';
import { SavedViewHeader } from './saved-view-header';
import { loadViews, publish } from './store';
import { ViewTitleMenu } from './view-title-menu';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import '@/components/data-table/data-table-menus';
import './view-title-menu-items';
import './saved-view-actions';
import './saved-view-name-box';

const LONG = 'Everything that blocks the release of the web interface and the phone view before the end of the year';
/** The address of the view `id` with `query` as what the list shows. */
const at = (id: string, query: string) => ({ url: `/items?view=${encodeURIComponent(`${query}&saved=${id}`)}` });

const meta = {
  title: 'Molecules/ViewTitleMenu',
  component: ViewTitleMenu,
  parameters: { layout: 'padded', router: at('ready', 'ready=1') },
  beforeEach: async ({ parameters }) => {
    publish({ views: null });
    resetViews();
    await startWorkflowStore(client);
    await loadViews(true);
    // Without the live feed the connection is stale and every save is off.
    if (parameters.offline) return connection.lost();
    return startLiveStore();
  },
  args: { name: 'Ready', changed: false, onName: fn(), onProblem: fn() },
  render: (args) => <PageHeader keepTitle title={<ViewTitleMenu {...args} />} />
} satisfies Meta<typeof ViewTitleMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The entries of the menu as the person reads them; it stays open. */
async function entries(canvasElement: HTMLElement, title: string): Promise<(string | null)[]> {
  await userEvent.click(within(canvasElement).getByRole('button', { name: title }));
  return (await within(document.body).findAllByRole('menuitem')).map((item) => item.textContent);
}
/** The check of a story runs on a closed menu: a closing one still holds its focus guards. */
async function close(): Promise<void> {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull());
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(await entries(canvasElement, 'Ready')).toEqual(['Save as new view…', 'Rename…', 'Set as home page', 'Delete']);
    await close();
  }
};

/** Two lines at most, the whole name in a tooltip once it is cut; the mark goes below, the chevron stays whole. */
export const varLongName: Story = {
  args: { name: LONG, changed: true },
  play: async ({ canvasElement }) => {
    const name = canvasElement.querySelector<HTMLElement>('[data-view-name]')!;
    await expect(name.getBoundingClientRect().height).toBeLessThanOrEqual(2 * Number.parseFloat(getComputedStyle(name).lineHeight) + 1);
    await userEvent.hover(name);
    await expect(name.title).toBe(name.scrollHeight > name.clientHeight ? LONG : '');
  }
};

/** No view is open and nothing is set: there is nothing to save. */
export const varItems: Story = {
  args: { name: 'Items' },
  parameters: { router: { url: '/items' } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Items' }));
    const entry = await within(document.body).findByRole('menuitem', { name: /Save as new view/ });
    await expect(entry).toHaveAttribute('aria-disabled', 'true');
    await expect(entry).toHaveAccessibleDescription('Filter, sort or switch the view first.');
    await close();
  }
};

/** On a phone "Views" stands beside the title; it opens another view. */
export const varPhone: Story = {
  render: () => <SavedViewHeader narrow />,
  globals: { viewport: { value: 'phone' } }
};

export const stateChanged: Story = {
  args: { changed: true },
  parameters: { router: at('ready', 'ready=1&f.priority=high') },
  play: async ({ canvasElement }) => {
    await expect(await entries(canvasElement, 'Ready, changed')).toEqual(['Save', 'Save as new view…', 'Discard changes', 'Rename…', 'Set as home page', 'Delete']);
    await close();
  }
};

/** Without a connection every entry that writes is off with the reason; "Discard changes" works. */
export const stateOffline: Story = {
  args: { changed: true },
  parameters: { offline: true, router: at('ready', 'ready=1&f.priority=high') },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Ready, changed' }));
    const body = within(document.body);
    for (const name of [/^Save(?! as)/, /Save as new view/, /Rename/, /home page/, /Delete/])
      await expect(await body.findByRole('menuitem', { name })).toHaveAccessibleDescription('Changes are paused until the connection is back.');
    await expect(body.getByRole('menuitem', { name: 'Discard changes' })).not.toHaveAttribute('aria-disabled', 'true');
    await close();
  }
};

/** The box in place of the title, as the title line of the items page shows it. */
export const stateNaming: Story = {
  render: () => <SavedViewHeader narrow={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Ready' }));
    await userEvent.click(await within(document.body).findByRole('menuitem', { name: 'Save as new view…' }));
    await expect(await canvas.findByRole('textbox', { name: 'Name of the new view' })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Save new view' })).toBeVisible();
  }
};

/** Enter opens the menu on its first entry; Escape closes it and gives the focus back to the title. */
export const interactionKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const title = within(canvasElement).getByRole('button', { name: 'Ready' });
    title.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(within(document.body).getAllByRole('menuitem')[0]).toHaveFocus());
    await close();
    await waitFor(() => expect(title).toHaveFocus());
  }
};
