import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { ItemContent } from '@/components/item-detail/item-content';
import { ancestors } from '@/components/item-detail/item-detail-model';
import type { ItemNav } from '@/components/item-detail/item-link';
import { ItemSideSheet, type ItemSideSheetProps } from '@/components/item-detail/item-side-sheet';

// The page places the form ahead of a menu pick through this module, which it loads anyway.
import { TypeGlyph } from '@/components/item/type-glyph';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { DrawerSpine } from '@/components/ui/drawer-spine';
import { SheetStack } from '@/components/ui/sheet-stack';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import { moveActions, type MoveVerbs } from '@/lib/move-actions';
import { orderConfig, siblingGroup, siblingPlaces, type Place } from '@/lib/order';
import { openParentIds, roadmapOff, scopableIds } from '@/lib/scope';
import { layoutSteps } from '@/lib/sheet-stack';
import { useItemEdit } from '@/lib/use-item-edit';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

export { placeEditForm } from '@/components/item-detail/item-side-sheet';

export type ItemDetailsProps = Omit<ItemSideSheetProps, 'id' | 'actions' | 'edit' | 'onEditingChange' | 'onClose' | 'children'> & {
  /** The stack of items, the first step first and the open one last. */
  path: readonly string[];
  /** How many full sheets stand side by side beside the list (1 or 2, by the room of the page); the older steps fold to spines. */
  sheets: 1 | 2;
  /** Set the list scope to an item (a view change: the open item stays, the sheet's history mark goes). */
  onScope: (id: string) => void;
  /** What the item menus of a sheet (its head, its child rows) ask of the page: Complete, Scrap, Delete (the page opens their dialogs), Archive, Unarchive, the moves and "New child". */
  verbs: Pick<ItemActionVerbs, 'copy' | 'roadmap' | 'waves' | 'status' | 'complete' | 'scrap' | 'remove' | 'archive' | 'unarchive' | 'create' | 'itemOff'> & MoveVerbs;
  /** "Edit" of a child row of step `from`. */
  onEdit: (id: string, from: number) => void;
  /** The item whose edit form is open, or `null`; only the top step shows a form. */
  editing: string | null;
  /** The pencil of a sheet opens its form (`id`); Save, Discard or Cancel close it (`null`). */
  onEditingChange: (id: string | null) => void;
  /** The top step closes (Escape, outside press, swipe). */
  onClose: () => void;
  /** Keep the first `count` steps; the rest go. */
  onKeep: (count: number) => void;
  /** A relation of step `from` opens as the next step. */
  onStep: (id: string, from: number) => void;
};

/** A long title as the label of a step in the path. */
const clip = (title: string) => (title.length > 30 ? `${title.slice(0, 29)}…` : title);

/**
 * The side sheets of the open items with the navigation of this router: the stack lives at `?item=<id>&item=<id>`, the view state stays. Beside
 * the list the newest steps stand side by side as full sheets and the older ones fold to spines; expanded, the top step takes the whole width
 * with the path above its title; on a phone the stack is one bottom sheet with the older steps above it. Choosing an older step drops every
 * step to its right. The items page loads it on the first open and keeps it mounted after it.
 *
 * It holds the edit session of the top step, so the typed values stay when the sheets mount anew (the window crosses the tablet breakpoint).
 * Beside the list the form opens at the whole width; when it closes, the width is as before, unless the person chose one meanwhile.
 */
export default function ItemDetails({ path, sheets: fullSheets, onScope, verbs, onEdit, editing, onEditingChange, onClose, onKeep, onStep, ...sheet }: ItemDetailsProps) {
  const router = useRouter();
  const { rows } = useSnapshot();
  const connection = useConnectionState();
  const workflow = useWorkflow();
  const top = path.length - 1;
  const title = (id: string) => rows.get(id)?.title ?? id;
  const formOpen = editing !== null && editing === path[top];
  const edit = useItemEdit(path[top], formOpen, (open) => onEditingChange(open ? path[top] : null), {
    close: () => onKeep(top),
    stayed: () => onKeep(path.length)
  });
  const { docked, expanded, onExpandedChange } = sheet;
  // The width before the form opened; `null` when the form did not widen the drawer, or the person chose a width meanwhile.
  const before = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (formOpen) {
      if (!docked) return;
      before.current = expanded;
      onExpandedChange(true);
    } else if (before.current !== null) {
      onExpandedChange(before.current);
      before.current = null;
    }
  }, [formOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- once per opening and closing of the form
  const config = useMemo(() => orderConfig(workflow), [workflow]);
  // Once per change of the store, not once per row.
  const scopable = useMemo(() => scopableIds(rows.values()), [rows]);
  const openParents = useMemo(() => openParentIds(rows.values(), workflow), [rows, workflow]);
  // The head of the drawer has the status control, so only the menus of the child rows offer "Set status…".
  const { place, unparent, moveToParent, status, ...common } = verbs;
  /** The item menu of the head and of each child row. `row`: the live row, or the answer about an archived item. */
  const menu = (
    id: string,
    row: { type: string; status: string; title: string; parentId?: string | null; archived?: boolean; children?: readonly unknown[] } | undefined,
    at: Place | undefined,
    more?: Partial<ItemActionVerbs>
  ) =>
    itemActions(id, {
      ...common,
      ...more,
      roadmapOff: roadmapOff(id, rows, workflow),
      // An archived item has no child in the list: the answer about it says whether it has some.
      waves: scopable.has(id) || (row?.archived && row.children?.length) ? verbs.waves : undefined,
      unarchive: verbs.unarchive && ((target, trigger) => verbs.unarchive!(target, trigger, row?.title)),
      move: row && !row.archived ? moveActions(id, row, at, workflow.types, { place, unparent, moveToParent }) : undefined,
      create: workflow.type(row?.type ?? '').childTypes?.length === 0 ? undefined : verbs.create,
      childless: !openParents.has(id),
      finished: workflow.status(row?.status ?? '').archive,
      archived: row?.archived,
      connection
    });
  const nav = (from: number): ItemNav => ({
    href: (to) => router.buildLocation({ to: '.', search: (prev) => ({ ...prev, item: [to] }) }).href,
    open: (to) => onStep(to, from)
  });
  const step = (index: number, dock: HTMLElement | null, trail?: ReactNode) => (
    <ItemSideSheet
      {...sheet}
      id={path[index]}
      actions={(row) => {
        const live = rows.get(path[index]);
        // The list can show only what one of the ancestors holds; the nearest comes first.
        const above = ancestors(rows, path[index], live?.parentId).flatMap((a) => (a.row ? [{ id: a.id, title: a.row.title }] : [])).reverse();
        return menu(path[index], row, live && siblingPlaces(siblingGroup(rows, live, config)).get(live.id), { above, showIn: onScope });
      }}
      edit={index === top ? edit : undefined}
      // The host makes the sheet of an older step the newest first: only the top step holds a form.
      onEditingChange={(open) => onEditingChange(open ? path[index] : null)}
      dock={dock}
      autoFocus={index === top}
      // Expanding an older sheet makes it the newest first: the expanded view shows the newest step.
      onExpandedChange={(next) => {
        if (index < top) onKeep(index + 1);
        before.current = null;
        onExpandedChange(next);
      }}
      trail={trail}
      onClose={(how) => (how === 'button' ? onKeep(index) : onClose())}
    >
      {(detail) => (
        <ItemContent
          key={path[index]}
          id={path[index]}
          nav={nav(index)}
          detail={detail}
          childMenu={(row, at) =>
            menu(row.id, row, at, {
              title: row.title,
              open: nav(index).open,
              edit: (id) => onEdit(id, index),
              status,
              scope: scopable.has(row.id) ? onScope : undefined
            })
          }
        />
      )}
    </ItemSideSheet>
  );
  const back = (index: number) => () => onKeep(index + 1);
  // Beside the list (and expanded, with the top step alone): the SheetStack puts each step in its own column of the side column.
  if (sheet.docked) {
    const { from, full } = sheet.expanded ? { from: top, full: top } : layoutSteps(path.length, fullSheets);
    const entries = path.slice(from).map((id, at) => {
      const index = from + at;
      return index < full
        ? {
            key: id,
            spine: (
              <DrawerSpine
                orientation="vertical"
                label={`Back to ${title(id)}`}
                glyph={rows.get(id) && <TypeGlyph type={rows.get(id)!.type} />}
                onClick={back(index)}
              >
                {title(id)}
              </DrawerSpine>
            )
          }
        : {
            key: id,
            // A click in an older sheet makes it the newest first; a relation it opens then goes on from there.
            onPress: index < top ? () => onKeep(index + 1) : undefined,
            sheet: (dock: HTMLElement) =>
              step(
                index,
                dock,
                sheet.expanded && top > 0 ? (
                  <Breadcrumb label="Path" items={path.slice(0, top).map((before, at) => ({ id: before, label: clip(title(before)), onSelect: back(at) }))} />
                ) : undefined
              )
          };
    });
    return <SheetStack dock={sheet.dock} entries={entries} expanded={sheet.expanded} />;
  }

  // On a phone: one modal bottom sheet; the older steps are lines above its title.
  const phone = step(
    top,
    null,
    top > 0 ? (
      <>
        {path.slice(0, top).map((id, index) => (
          <DrawerSpine key={id} orientation="horizontal" label={`Back to ${title(id)}`} glyph={rows.get(id) && <TypeGlyph type={rows.get(id)!.type} />} onClick={back(index)}>
            {title(id)}
          </DrawerSpine>
        ))}
      </>
    ) : undefined
  );
  return phone;
}
