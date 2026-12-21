import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { CompleteDialog, DeleteDialog, EmptyTrashDialog, ScrapDialog } from './item-dialogs-drafts';

// Three questions about the dialogs of the write features (beans-d3bc, package D): how the main button looks (Complete and Scrap), how
// Delete names the links, and the one proposal for Empty trash. Each canvas holds one button that opens the dialog; nothing is written.

const TITLE = 'Expand the drawer to the full width of the page';
const meta = { title: 'Drafts/ItemDialogs', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const opener = (label: string) => <Button appearance="outline">{label}</Button>;

/** Complete with a framed main button, like every button of the app today. */
export const CompleteFramed: Story = { render: () => <CompleteDialog title={TITLE} trigger={opener('Complete…')} /> };

/** Complete with a filled main button in the brand colour. */
export const CompleteFilled: Story = { render: () => <CompleteDialog title={TITLE} main="filled" trigger={opener('Complete…')} /> };

/** Scrap with a framed main button. The reason is required. */
export const ScrapFramed: Story = { render: () => <ScrapDialog title={TITLE} trigger={opener('Scrap…')} /> };

/** Scrap with a filled main button. */
export const ScrapFilled: Story = { render: () => <ScrapDialog title={TITLE} main="filled" trigger={opener('Scrap…')} /> };

/** A: Delete lists every item that links to it and every attachment, with the rule for the links. */
export const DeleteLists: Story = { render: () => <DeleteDialog look="lists" trigger={opener('Delete…')} /> };

/** B: Delete says in two sentences how many links and attachments there are; the names open on request. */
export const DeleteCounts: Story = { render: () => <DeleteDialog look="counts" trigger={opener('Delete…')} /> };

/** Empty trash asks once; it is the only step in the trash that cannot be undone. */
export const EmptyTrash: Story = { render: () => <EmptyTrashDialog count={3} trigger={opener('Empty trash…')} /> };

/** Complete asks for a summary and a commit; both are optional. */
export const interactionCompleteOpens: Story = {
  render: () => <CompleteDialog title={TITLE} trigger={opener('Complete…')} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Complete…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Complete item' });
    await waitFor(() => expect(within(dialog).getByLabelText('Summary')).toBeVisible());
    await expect(within(dialog).getByLabelText('Commit')).toBeVisible();
  }
};

/** Delete names the items that link to the deleted item and its attachments. */
export const interactionDeleteNamesLinks: Story = {
  render: () => <DeleteDialog look="lists" trigger={opener('Delete…')} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Delete…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' });
    await waitFor(() => expect(within(dialog).getByRole('list', { name: 'Items that link to it' })).toBeVisible());
    await expect(within(dialog).getByRole('list', { name: 'Attachments' })).toBeVisible();
  }
};
