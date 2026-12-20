import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { GroupRowDraft, type Look as GroupLook } from './group-row-drafts';
import { MenuSurfaceDraft, type Surface } from './menu-surface-drafts';
import { ToolbarDraft, type Look } from './item-toolbar-drafts';

// Two owner questions in one place. 1: the look of the item toolbar (plan 21.2, 21.4, 21.6, beans-6xgn): A, B and C, each in the List and
// the Roadmap view, opened in one state (Ready on, Status and Blocking set). 2: the surface of the overlay menus (plan 21.5, beans-hpul):
// today's look beside S1 and S2. The owner picks; the build follows; this folder is deleted then.

/** One look in the List and in the Roadmap view, each bar with its own state. */
function Looks({ look }: { look: Look }) {
  return (
    <div className="flex flex-col gap-6">
      {(['list', 'roadmap'] as const).map((view) => (
        <section key={view} aria-label={`${view === 'list' ? 'List' : 'Roadmap'} view`} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-text-muted">{view === 'list' ? 'List view' : 'Roadmap view'}</h3>
          <ToolbarDraft look={look} start={view} />
        </section>
      ))}
    </div>
  );
}

const meta = {
  title: 'Drafts/ItemToolbar',
  parameters: { layout: 'padded' }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** The proof: Ready is on and named, the view button shows its view, a pick switches it, Ready flips. */
const proof: Story['play'] = async ({ canvasElement }) => {
  const list = within(within(canvasElement).getByRole('region', { name: 'List view' }));
  const roadmap = within(within(canvasElement).getByRole('region', { name: 'Roadmap view' }));
  await expect(list.getByRole('button', { name: 'Ready' })).toHaveAttribute('aria-pressed', 'true');
  await expect(roadmap.getByRole('button', { name: 'View: Roadmap' })).toBeVisible();
  await userEvent.click(list.getByRole('button', { name: 'Ready' }));
  await expect(list.getByRole('button', { name: 'Ready' })).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(list.getByRole('button', { name: 'View: List' }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Board' }));
  await expect(await list.findByRole('button', { name: 'View: Board' })).toBeVisible();
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};

/** A, calm buttons: borderless icon buttons in groups cut by a thin divider; Ready is a toggle with its word. */
export const VariantA: Story = { render: () => <Looks look="A" /> };

/** B, buttons that show their state: Ready and the view are each one framed button; the groups stand apart by a gap. */
export const VariantB: Story = { render: () => <Looks look="B" /> };

/** C, fewer controls: Ready is a word inside the Filter and Sort group, then the view, then the cog and Help, all borderless. */
export const VariantC: Story = { render: () => <Looks look="C" /> };

/** Clicking through A: the toggle flips, the view menu opens and a pick switches the view. The other looks share the parts. */
export const interactionBar: Story = { render: () => <Looks look="A" />, play: proof };

/** A at phone width: the bar wraps to two lines. */
export const VariantAPhone: Story = { ...VariantA, globals: { viewport: { value: 'phone' } } };

/** B at phone width. */
export const VariantBPhone: Story = { ...VariantB, globals: { viewport: { value: 'phone' } } };

/** C at phone width. */
export const VariantCPhone: Story = { ...VariantC, globals: { viewport: { value: 'phone' } } };

const surface = (name: Surface): Story['render'] =>
  function MenuSurface() {
    return <MenuSurfaceDraft surface={name} />;
  };

const menus: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole('region')).toHaveLength(4);
  const values = within(canvas.getByRole('region', { name: 'Filter: Status values' }));
  await expect(values.getByRole('checkbox', { name: 'All' })).toHaveAttribute('aria-checked', 'mixed');
  await userEvent.click(values.getByRole('checkbox', { name: 'All' }));
  await expect(values.getByRole('checkbox', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
  const settings = within(canvas.getByRole('region', { name: 'View settings' }));
  await userEvent.click(settings.getByRole('menuitemcheckbox', { name: 'Tags' }));
  await expect(settings.getByRole('menuitemcheckbox', { name: 'Tags' })).toHaveAttribute('aria-checked', 'true');
};

/** Today: the popover surface, loose padding, a framed search, bare field names, a Close button. */
export const MenuToday: Story = { render: surface('today') };

/** S1: a quiet step above the page (`shell`), hairline border, small shadow, 14 px rows, tint highlight, inset search, no Close. */
export const MenuS1: Story = { render: surface('S1') };

/** S2: the page tone with a stronger border, an accent bar and tint on the highlighted row, a line search, no Close. */
export const MenuS2: Story = { render: surface('S2') };

/** Clicking through S1: the All box of Status turns from mixed to checked, and a View settings item flips. The other looks share the markup. */
export const interactionMenus: Story = { render: surface('S1'), play: menus };

const group = (look: GroupLook): Story['render'] =>
  function GroupRows() {
    return <GroupRowDraft look={look} />;
  };

const groups: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByTestId('group-row').length).toBeGreaterThanOrEqual(4);
  await expect(canvas.getByRole('region', { name: 'Roadmap view: lines' })).toBeVisible();
};

/** Today: a List section is a plain row, a Roadmap line sits on the shell tone under a hairline. */
export const GroupToday: Story = { render: group('today'), play: groups };

/** G1: every group row on the group tone with a hairline above, in both views. */
export const GroupG1: Story = { render: group('G1'), play: groups };

/** G2: a bar in the status colour at the left edge (brand colour on a line), a bolder label; the text keeps the text colour. */
export const GroupG2: Story = { render: group('G2'), play: groups };
