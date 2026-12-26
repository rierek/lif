import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { Fragment, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { tagOptions } from '@/components/find/facet-state';
import { ConflictBanner } from '@/components/item-edit/conflict-banner';
import { conflictBannerProps } from '@/components/item-edit/conflict-banner-model';
import { applyExtra, extraDifferences, extraRows, settledExtra } from '@/components/item-edit/extra-keys-model';
import { WriteNotice } from '@/components/item-edit/write-notice';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { ItemMenu } from '@/components/item/item-menu';
import { lazyPart } from '@/lib/lazy-part';
import { StatusLabel } from '@/components/item/status-label';
import { TagList } from '@/components/item/tag-list';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { SideSheet, type SideSheetProps } from '@/components/ui/side-sheet';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ValueMenu } from '@/components/ui/value-menu';
import { useBreakpoint } from '@/lib/breakpoints';
import type { ItemAction } from '@/lib/interaction-core';
import { applyPatch } from '@/lib/item-write';
import { searchItems } from '@/lib/item-refs';
import type { Row } from '@/lib/live-store';
import type { ItemEdit } from '@/lib/use-item-edit';
import { usePageStatus } from '@/lib/page-check';
import { DISABLED_TEXT, itemWriter, useItemWrite } from '@/lib/use-item-write';
import { FORM_FIRST, itemOffs } from '@/lib/item-off';
import { useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { ItemMeta } from './item-meta';
import { seeTaskText, useTaskError } from './task-error';
import { useItemDetail, type ItemDetail } from './use-item-detail';


// The form loads with the first pencil, not with the drawer.
const ItemEditForm = lazyPart(() => import('@/components/item-edit/item-edit-form').then((m) => m.ItemEditForm));
const DescriptionField = lazyPart(() => import('@/components/item-edit/description-field').then((m) => m.DescriptionField));
const ExtraKeysField = lazyPart(() => import('@/components/item-edit/extra-keys-field').then((m) => m.ExtraKeysField));
/** Puts the form in place before a menu's "Edit" is picked: a part that is still to be drawn leaves the typed letters to the page. */
export const placeEditForm = () => Promise.allSettled([ItemEditForm.place(), DescriptionField.place(), ExtraKeysField.place()]);

/** What the head shows: the row of the list, or what the server says of an item the list does not hold (then with its children). */
export type SheetRow = Row & { children?: readonly unknown[] };

export type ItemSideSheetProps = Omit<SideSheetProps, 'title' | 'lead' | 'meta' | 'children'> & {
  /** The item the sheet shows; it stays while the sheet leaves. */
  id: string;
  /**
   * The actions of the item (`itemActions`) for its row, which only the sheet knows of an archived item: the item menu stands right of
   * the ID. No menu without actions. The buttons "Archive" (phone) and "Unarchive" in the head run the entry of that name.
   */
  actions?: (row: SheetRow) => readonly ItemAction[];
  /** The pencil opens the form (`true`). Without it the sheet has no pencil. */
  onEditingChange?: (editing: boolean) => void;
  /**
   * The edit session of the item (`useItemEdit`) for the sheet that can hold a form, the top step: while it is editing, the form shows in
   * place of the content. The host calls it, so the typed values outlive the sheet.
   */
  edit?: ItemEdit;
  /** The sheet tells why the item takes no Complete, Scrap or move now (its conflict, not in the list, its form with changes), `null` when it does; the host's menus read it. */
  onItemOff?: (id: string, off: string | null) => void;
  /** The content of the item (`ItemContent` with the navigation of the host), with what the sheet asked about the item. */
  children: (detail: ItemDetail) => ReactNode;
};

/**
 * The side sheet of one item (owner pick D). Above its title the type, the priority and the ID (ItemMeta) with the pencil and the item
 * menu; under it the status as a one-click menu, which saves at once, and the tags; then the content the host passes. The pencil opens the
 * edit form in place of the content; the head then names the form and keeps the status menu. A conflict or a refused write shows above the
 * content, in the form above the fields. It holds no routing: the host sets `open` and answers `onClose`. An archived item is not in the
 * store: the head shows what the server says of it, with the mark "Archived" and "Unarchive" in place of every control that edits.
 */
export function ItemSideSheet({ id, actions, edit, onEditingChange, onItemOff, children, ...sheet }: ItemSideSheetProps) {
  const workflow = useWorkflow();
  // A narrow tablet has the modal sheet too, so "not docked" does not say phone.
  const phone = useBreakpoint() === 'phone';
  const loaded = useStoreLoaded();
  const { rows } = useSnapshot();
  const write = useItemWrite(id);
  const editing = edit?.editing ?? false;
  const dirty = edit?.dirty ?? false;
  // With a session the banner goes through it, so the form follows; without one, straight to the write.
  const writes = edit ?? write;
  const item = write.row;
  // A form keeps what it shows when its item leaves the list: the last row, with the changes on top.
  const lastRow = useRef(item);
  if (item) lastRow.current = item;
  const gone = editing && !item && lastRow.current !== undefined;
  const shown = gone ? applyPatch(lastRow.current!, write.pending) : write.shown;
  const detail = useItemDetail(id, editing);
  const form = editing && shown;
  // Not in the list: what the server says the item is, an archived one or one the list does not hold yet.
  const outside = item ? undefined : (detail.item ?? undefined);
  const head: SheetRow | undefined = shown ?? outside;
  const archived = outside?.archived === true;
  // A tick refused while the form is open is told here; the read view tells it under the description.
  const tickError = useTaskError(id, sheet.open);
  useEffect(() => {
    if (detail.item) seeTaskText(detail.item);
  }, [detail.item?.etag]); // eslint-disable-line react-hooks/exhaustive-deps -- once per version read
  // The description starts from the text of the item and follows it: with its newest version, so no older answer gets in. A ticked
  // box that is still on its way is waited for, so the draft starts on the text after it.
  // While a write runs, its version is not known as ours yet: what is loaded stays. A first load waits only for a write of the text.
  const waits = write.view.state === 'saving' && (edit?.text !== null || write.pending.body !== undefined);
  useEffect(() => {
    if (form && edit && detail.item && item && !waits) edit.loadText(detail.item, itemWriter.version(id)!);
  }, [Boolean(form), detail.item?.etag, item?.etag, waits]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gone) return;
    // With nothing typed the form closes and the read view says what the server knows.
    if (dirty) edit!.gone();
    else edit!.cancel();
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sheet.open) detail.forget();
  }, [sheet.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const storedExtra = detail.item ? applyExtra(detail.item.extra ?? {}, itemWriter.missingExtra(id, detail.item.etag)) : null;
  // A change on disk that wrote what the person typed is no conflict: once its values are read, those keys leave the draft.
  const conflictRead = write.view.state === 'conflict' && detail.item !== undefined && detail.item.etag === item?.etag;
  useEffect(() => {
    if (conflictRead && storedExtra) for (const key of settledExtra(storedExtra, write.pending)) write.forgetExtra(key);
  }, [conflictRead, detail.item?.etag]); // eslint-disable-line react-hooks/exhaustive-deps -- once per version read
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const left = seen === id && !item;
  // The heading takes the focus again once a conflict is resolved: the banner button that had it is gone.
  const [resolved, setResolved] = useState(0);
  const connectionReason = write.disabledReason;
  const { signedOut } = usePageStatus();
  const reasonCode = gone ? 'not-live' : (connectionReason ?? (editing && edit?.text?.conflict ? 'conflict' : null));
  const reason = reasonCode && DISABLED_TEXT[reasonCode];
  const blocked = write.disabledReason === 'conflict' || write.disabledReason === 'not-live' || write.disabledReason === 'waiting';
  // An archived item is in no list, and that is no reason against "Unarchive".
  const itemOff = archived ? null : blocked ? DISABLED_TEXT[write.disabledReason!] : dirty ? FORM_FIRST : null;
  useEffect(() => {
    // The command palette reads it too.
    const report = (off: string | null) => {
      if (off) itemOffs.set(id, off);
      else itemOffs.delete(id);
      onItemOff?.(id, off);
    };
    report(itemOff);
    return () => {
      // A save the person left holds the item also without its sheet: the row menu keeps Complete and Scrap off until it has ended.
      const held = () => {
        const view = itemWriter.view(id);
        return view.state === 'saving' && view.left;
      };
      if (!held()) return report(null);
      report(DISABLED_TEXT.waiting);
      const stop = itemWriter.subscribe(() => {
        if (held()) return;
        stop();
        report(null);
      });
    };
  }, [onItemOff, id, itemOff]);
  const text = editing ? (edit?.text ?? null) : null;
  const textDiffers = text !== null && text.draft !== text.base.body;
  const banner = conflictBannerProps(
    write.view,
    {
      keepMine: () => void writes.keepMine().then(() => setResolved((n) => n + 1)),
      reload: () => {
        writes.reload();
        setResolved((n) => n + 1);
      }
    },
    editing && storedExtra
      ? [
          ...extraDifferences(storedExtra, write.pending),
          ...(textDiffers && !edit!.stale ? [{ key: 'body', label: 'Description', disk: text.base.body, pending: text.draft }] : [])
        ]
      : undefined,
    editing ? { conflict: text?.conflict ?? false, keepMineOff: textDiffers && edit!.stale } : undefined,
    (other) => rows.get(other)?.title ?? other
  );
  // While the item of a changed form is gone, that alone is true: a conflict and a refused save wait until it is back.
  const notices =
    gone && dirty ? (
      <Alert
        appearance="banner"
        heading="This item left the list (deleted or archived on disk). Your changes were not saved."
        actions={text && <CopyButton text={text.draft} what="the description" label="Copy the description" />}
        data-testid="gone-banner"
      >
        Copy what you need before you close the form. If the item comes back, you can go on here.
      </Alert>
    ) : (
      <>
        {banner && <ConflictBanner {...banner} />}
        <WriteNotice view={write.view} onDismiss={writes.dismiss} />
        {edit?.error && <Alert>{edit.error}</Alert>}
        {form && tickError && <Alert>{tickError}</Alert>}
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
  const pencil = shown && onEditingChange && (
    <Button icon={Pencil} size="small" label="Edit item" disabled={writesOff} title={writesOff ? reason! : 'Edit item'} onClick={() => onEditingChange(true)} />
  );
  const entries = (head && actions?.(head)) || [];
  // The one move the head offers as a button: back out of the archive at every width, into it on a phone alone (D113).
  const move = entries.find((entry) => entry.id === (archived ? 'item.unarchive' : phone ? 'item.archive' : undefined));
  const moveButton = move && (
    <Button appearance="outline" size="small" icon={archived ? ArchiveRestore : Archive} disabled={move.disabled !== undefined} title={move.disabled} onClick={(event) => move.run(event.currentTarget)}>
      {move.label}
    </Button>
  );
  return (
    <>
      <SideSheet
        {...sheet}
        fill={Boolean(form)}
        autoFocus={(sheet.autoFocus ?? true) && !editing}
        focusKey={`${id}:${resolved}`}
        // Escape takes the form back; a press outside or a swipe (the phone sheet) closes like Close.
        onClose={(how) => (edit?.editing ? (how === 'escape' ? edit.cancel() : edit.closeSheet()) : sheet.onClose(how))}
        title={form ? 'Edit item' : ((item ?? outside)?.title ?? (loaded ? id : 'Loading'))}
        lead={
          head &&
          (form ? (
            <Stack direction="row" justify="between" align="center" gap={2} wrap>
              {status}
              <CopyButton text={id} what="the id" />
            </Stack>
          ) : (
            <ItemMeta
              id={id}
              row={head}
              menu={
                <>
                  {pencil}
                  {entries.length > 0 && <ItemMenu title={head.title} actions={entries} size="small" />}
                </>
              }
            />
          ))
        }
        meta={
          head &&
          (form ? (
            <Text variant="description">{item?.title ?? lastRow.current?.title}</Text>
          ) : (
            <Stack gap={1}>
              <Stack direction="row" gap={2} align="center" wrap>
                {status || <StatusLabel status={head.status} />}
                {archived && <Badge appearance="outline">Archived</Badge>}
                <BlockedGlyph id={id} />
                {!archived && moveButton}
                {head.tags.length > 0 && <TagList tags={head.tags} />}
                {archived && moveButton}
              </Stack>
              {archived && <Text variant="description">Archived. Unarchive it to change it.</Text>}
              {/* Touch has no hover: the reason of the grey button stands under it on a phone and on every other touch screen. */}
              {move?.disabled && (phone || window.matchMedia('(pointer: coarse)').matches) && <Text variant="description">{move.disabled}</Text>}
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
              links={{ item: id, stored: detail.item ?? null, own: item ?? lastRow.current, pending: write.pending, rows, loadError: detail.error?.message, refusal: edit.error }}
              extraKeys={
                <Suspense fallback={null}>
                  <ExtraKeysField
                    rows={storedExtra && extraRows(storedExtra, write.pending, edit.added)}
                    error={detail.error?.message}
                    disabled={reason !== null}
                    busy={edit.saving || write.view.state === 'saving'}
                    onAdd={edit.extra.add}
                    onChange={edit.extra.set}
                    onRemove={edit.extra.remove}
                    onKeep={edit.extra.keep}
                  />
                </Suspense>
              }
              description={
                <Suspense fallback={null}>
                  <DescriptionField
                    value={text?.draft ?? null}
                    error={text ? undefined : detail.error?.message}
                    onRetry={detail.refetch}
                    onShown={edit.shownText}
                    onChange={edit.typeText}
                    disabled={gone}
                    search={(query) => searchItems(rows.values(), query, id)}
                    loaded={detail.loaded}
                    onLoad={detail.load}
                  />
                </Suspense>
              }
              banner={notices}
              bannerFocus={edit.attention}
              facts={{ restored: edit.restored, signedOut, reason: reasonCode, textLoading: edit.stale, saving: edit.saving || write.view.state === 'saving', leaving: edit.leaving, slow: edit.slow, unanswered: edit.unanswered, inPart: edit.inPart, refused: edit.error !== null, dirty, saved: edit.saved }}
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
            <Fragment key={left ? 'gone' : 'here'}>{children(detail)}</Fragment>
          </Stack>
        )}
      </SideSheet>
      {edit?.asking && <DiscardChangesDialog open title={item?.title ?? lastRow.current?.title ?? id} unanswered={edit.asking === 'unanswered'} onKeep={edit.keep} onDiscard={edit.discard} />}
    </>
  );
}
