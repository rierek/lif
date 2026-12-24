import { Pencil } from 'lucide-react';
import { Fragment, Suspense, useEffect, useState, type ReactNode } from 'react';
import { tagOptions } from '@/components/find/facet-state';
import { ConflictBanner } from '@/components/item-edit/conflict-banner';
import { conflictBannerProps } from '@/components/item-edit/conflict-banner-model';
import { applyExtra, extraDifferences, extraRows, settledExtra } from '@/components/item-edit/extra-keys-model';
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
import { lazyPart } from '@/lib/lazy-part';
import type { ItemEdit } from '@/lib/use-item-edit';
import { DISABLED_TEXT, itemWriter, useItemWrite } from '@/lib/use-item-write';
import { useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { ItemMeta } from './item-meta';
import { useItemBody } from './use-item-body';

// The form loads with the first pencil, not with the drawer.
const ItemEditForm = lazyPart(() => import('@/components/item-edit/item-edit-form').then((m) => m.ItemEditForm));
const ExtraKeysField = lazyPart(() => import('@/components/item-edit/extra-keys-field').then((m) => m.ExtraKeysField));

export type ItemSideSheetProps = Omit<SideSheetProps, 'title' | 'lead' | 'meta' | 'children'> & {
  /** The item the sheet shows; it stays while the sheet leaves. */
  id: string;
  /** The actions of the item (`itemActions`): the item menu stands right of the ID. No menu without actions. */
  actions?: readonly ItemAction[];
  /** The pencil opens the form (`true`). Without it the sheet has no pencil. */
  onEditingChange?: (editing: boolean) => void;
  /**
   * The edit session of the item (`useItemEdit`) for the sheet that can hold a form, the top step: while it is editing, the form shows in
   * place of the content. The host calls it, so the typed values outlive the sheet.
   */
  edit?: ItemEdit;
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
export function ItemSideSheet({ id, actions = [], edit, onEditingChange, onItemOff, children, ...sheet }: ItemSideSheetProps) {
  const workflow = useWorkflow();
  const loaded = useStoreLoaded();
  const { rows } = useSnapshot();
  const write = useItemWrite(id);
  const editing = edit?.editing ?? false;
  const dirty = edit?.dirty ?? false;
  // With a session the banner goes through it, so the form follows; without one, straight to the write.
  const writes = edit ?? write;
  const item = write.row;
  const shown = write.shown;
  // The stored extra keys for the form: the read view is not on screen then, so the form asks for the item, again when the row moves.
  const [body, refetch] = useItemBody(id, editing);
  const answered = body.data?.item;
  useEffect(() => {
    if (editing && answered && item && answered.etag !== item.etag) refetch();
  }, [editing, item?.etag, answered?.etag]); // eslint-disable-line react-hooks/exhaustive-deps -- the two versions decide
  const storedExtra = answered ? applyExtra(answered.extra ?? {}, itemWriter.missingExtra(id, answered.etag)) : null;
  // A change on disk that wrote what the person typed is no conflict: once its values are read, those keys leave the draft.
  const conflictRead = write.view.state === 'conflict' && answered != null && answered.etag === item?.etag;
  useEffect(() => {
    if (conflictRead && storedExtra) for (const key of settledExtra(storedExtra, write.pending)) write.forgetExtra(key);
  }, [conflictRead, answered?.etag]); // eslint-disable-line react-hooks/exhaustive-deps -- once per version read
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  // The heading takes the focus again once a conflict is resolved: the banner button that had it is gone.
  const [resolved, setResolved] = useState(0);
  const reason = write.disabledReason && DISABLED_TEXT[write.disabledReason];
  const blocked = write.disabledReason === 'conflict' || write.disabledReason === 'not-live' || write.disabledReason === 'waiting';
  const itemOff = blocked ? DISABLED_TEXT[write.disabledReason!] : dirty ? FORM_FIRST : null;
  useEffect(() => {
    if (!onItemOff) return;
    onItemOff(id, itemOff);
    return () => onItemOff(id, null);
  }, [onItemOff, id, itemOff]);
  const banner = conflictBannerProps(
    write.view,
    {
      keepMine: () => void writes.keepMine().then(() => setResolved((n) => n + 1)),
      reload: () => {
        writes.reload();
        setResolved((n) => n + 1);
      }
    },
    editing && storedExtra ? extraDifferences(storedExtra, write.pending) : undefined
  );
  const notices = (
    <>
      {banner && <ConflictBanner {...banner} />}
      <WriteNotice view={write.view} onDismiss={writes.dismiss} />
      {edit?.error && <Alert>{edit.error}</Alert>}
    </>
  );
  const status = shown && (
    <ValueMenu
      field="Status"
      value={shown.status}
      choices={workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))}
      disabled={reason ?? (dirty ? FORM_FIRST : null)}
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
        // Escape takes the form back; a press outside or a swipe (the phone sheet) closes like Close.
        onClose={(how) => (edit?.editing ? (how === 'escape' ? edit.cancel() : edit.closeSheet()) : sheet.onClose(how))}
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
        {form && edit ? (
          <Suspense fallback={<Text variant="body" role="status">Loading</Text>}>
            <ItemEditForm
              values={shown}
              parent={edit.newParent ? { title: edit.newParent.title, newType: edit.newParent.type } : shown.parentId ? { id: shown.parentId, title: rows.get(shown.parentId)?.title ?? shown.parentId } : null}
              parentFor={{ items: id }}
              tagOptions={tagOptions(rows.values())}
              onChange={edit.change}
              onCreateParent={edit.createParent}
              extraKeys={
                <Suspense fallback={null}>
                  <ExtraKeysField
                    rows={storedExtra && extraRows(storedExtra, write.pending, edit.added)}
                    error={body.error?.message}
                    disabled={reason !== null}
                    busy={edit.saving || write.view.state === 'saving'}
                    onAdd={edit.extra.add}
                    onChange={edit.extra.set}
                    onRemove={edit.extra.remove}
                    onKeep={edit.extra.keep}
                  />
                </Suspense>
              }
              banner={notices}
              bannerFocus={edit.attention}
              facts={{ reason: write.disabledReason, saving: edit.saving || write.view.state === 'saving', leaving: edit.leaving, slow: edit.slow, unanswered: edit.unanswered, refused: edit.error !== null, dirty, saved: edit.saved }}
              onShowMessage={edit.showMessage}
              onSaveStay={() => void edit.save(true)}
              disabled={reason}
              edge={sheet.docked ? 'docked' : 'edge'}
              onSave={() => void edit.save()}
              onCancel={edit.cancel}
            />
          </Suspense>
        ) : (
          <Stack gap={4}>
            {notices}
            <Fragment key={gone ? 'gone' : 'here'}>{children}</Fragment>
          </Stack>
        )}
      </SideSheet>
      {edit?.asking && <DiscardChangesDialog open unanswered={edit.asking === 'unanswered'} onKeep={edit.keep} onDiscard={edit.discard} />}
    </>
  );
}
