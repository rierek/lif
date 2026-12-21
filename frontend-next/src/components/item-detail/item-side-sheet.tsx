import { Pencil } from 'lucide-react';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { tagOptions } from '@/components/find/facet-state';
import { ConflictBanner } from '@/components/item-edit/conflict-banner';
import { conflictBannerProps } from '@/components/item-edit/conflict-banner-model';
import { ItemEditForm } from '@/components/item-edit/item-edit-form';
import { WriteNotice } from '@/components/item-edit/write-notice';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { ItemMenu } from '@/components/item/item-menu';
import { StatusLabel } from '@/components/item/status-label';
import { TagList } from '@/components/item/tag-list';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { SideSheet, type SideSheetProps } from '@/components/ui/side-sheet';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ValueMenu } from '@/components/ui/value-menu';
import type { ItemAction } from '@/lib/item-actions';
import { useItemEdit } from '@/lib/use-item-edit';
import { DISABLED_TEXT } from '@/lib/use-item-write';
import { useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { ItemMeta } from './item-meta';

export type ItemSideSheetProps = Omit<SideSheetProps, 'title' | 'lead' | 'meta' | 'children'> & {
  /** The item the sheet shows; it stays while the sheet leaves. */
  id: string;
  /** The actions of the item (`itemActions`): the item menu stands right of the ID. No menu without actions. */
  actions?: readonly ItemAction[];
  /** The edit form shows in place of the content (the pencil, or Edit in a row menu, opened it). */
  editing?: boolean;
  /** The pencil opens the form (`true`); Save, Discard or Cancel close it (`false`). Without it the sheet has no pencil. */
  onEditingChange?: (editing: boolean) => void;
  /** The sheet tells why the item takes no Complete or Scrap now (its conflict, not in the list, its form with changes), `null` when it does; the host's menus read it. */
  onItemOff?: (id: string, off: string | null) => void;
  /** The content of the item (`ItemContent` with the navigation of the host). */
  children: ReactNode;
};

/** The status menu is off while the form holds changes: a status pick would send them with it. */
const FORM_FIRST = 'Save or cancel the changes of the form first.';

/**
 * The side sheet of one item (owner pick D). Above its title the type, the priority and the ID (ItemMeta) with the pencil and the item
 * menu; under it the status as a one-click menu, which saves at once, and the tags; then the content the host passes. The pencil opens the
 * edit form in place of the content; the head then names the form and keeps the status menu. A conflict or a refused write shows above the
 * content, in the form above the fields. It holds no routing: the host sets `open` and answers `onClose`. An archived item is not in the
 * store: the sheet shows its ID, and the content shows the head itself.
 */
export function ItemSideSheet({ id, actions = [], editing = false, onEditingChange, onItemOff, children, ...sheet }: ItemSideSheetProps) {
  const workflow = useWorkflow();
  const loaded = useStoreLoaded();
  const { rows } = useSnapshot();
  const edit = useItemEdit(id, editing, onEditingChange ?? (() => {}), () => sheet.onClose('button'));
  const { write } = edit;
  const item = write.row;
  const shown = write.shown;
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  // The heading takes the focus again once a conflict is resolved: the banner button that had it is gone.
  const [resolved, setResolved] = useState(0);
  const reason = write.disabledReason && DISABLED_TEXT[write.disabledReason];
  const itemOff = write.disabledReason === 'conflict' || write.disabledReason === 'not-live' ? DISABLED_TEXT[write.disabledReason] : edit.dirty ? FORM_FIRST : null;
  useEffect(() => {
    if (!onItemOff) return;
    onItemOff(id, itemOff);
    return () => onItemOff(id, null);
  }, [onItemOff, id, itemOff]);
  const banner = conflictBannerProps(write.view, {
    keepMine: () => void edit.keepMine().then(() => setResolved((n) => n + 1)),
    reload: () => {
      edit.reload();
      setResolved((n) => n + 1);
    }
  });
  const notices = (
    <>
      {banner && <ConflictBanner {...banner} />}
      <WriteNotice view={write.view} onDismiss={edit.dismiss} />
      {edit.error && <Alert>{edit.error}</Alert>}
    </>
  );
  const status = shown && (
    <ValueMenu
      field="Status"
      value={shown.status}
      choices={workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))}
      disabled={reason ?? (edit.dirty ? FORM_FIRST : null)}
      onPick={(next) => void write.write({ status: next })}
    >
      <StatusLabel status={shown.status} />
    </ValueMenu>
  );
  const writesOff = write.disabledReason !== null && write.disabledReason !== 'conflict';
  const pencil = onEditingChange && (
    <Button icon={Pencil} size="small" label="Edit item" disabled={writesOff} title={writesOff ? reason! : 'Edit item'} onClick={() => onEditingChange(true)} />
  );
  const form = editing && shown;
  return (
    <>
      <SideSheet
        {...sheet}
        autoFocus={(sheet.autoFocus ?? true) && !editing}
        focusKey={`${id}:${resolved}`}
        onClose={(how) => (editing ? (how === 'button' ? edit.closeSheet() : edit.cancel()) : sheet.onClose(how))}
        title={form ? 'Edit item' : (item?.title ?? (loaded ? id : 'Loading'))}
        lead={
          shown &&
          (form ? (
            <Stack direction="row" justify="between" align="center" gap={2} wrap>
              {status}
              <CopyButton text={id} what="the id" />
            </Stack>
          ) : (
            <ItemMeta
              id={id}
              row={shown}
              menu={
                <>
                  {pencil}
                  {actions.length > 0 && <ItemMenu title={shown.title} actions={actions} size="small" />}
                </>
              }
            />
          ))
        }
        meta={
          shown &&
          (form ? (
            <Text variant="description">{item?.title}</Text>
          ) : (
            <Stack direction="row" gap={2} align="center">
              {status}
              <BlockedGlyph id={id} />
              {shown.tags.length > 0 && <TagList tags={shown.tags} />}
            </Stack>
          ))
        }
      >
        {form ? (
          <ItemEditForm
            values={shown}
            parent={edit.newParent ? { title: edit.newParent.title, newType: edit.newParent.type } : shown.parentId ? { id: shown.parentId, title: rows.get(shown.parentId)?.title ?? shown.parentId } : null}
            parentFor={{ items: id }}
            tagOptions={tagOptions(rows.values())}
            onChange={edit.change}
            onCreateParent={edit.createParent}
            banner={notices}
            disabled={reason}
            saving={edit.saving}
            edge={sheet.docked ? 'docked' : 'edge'}
            onSave={() => void edit.save()}
            onCancel={edit.cancel}
          />
        ) : (
          <Stack gap={4}>
            {notices}
            <Fragment key={gone ? 'gone' : 'here'}>{children}</Fragment>
          </Stack>
        )}
      </SideSheet>
      {edit.asking && <DiscardChangesDialog open onKeep={edit.keep} onDiscard={edit.discard} />}
    </>
  );
}
