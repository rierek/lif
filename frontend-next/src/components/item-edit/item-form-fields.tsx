import type { ReactNode } from 'react';
import type { ParentFor } from '@/components/item-picker/parent-picker';
import { PriorityLabel } from '@/components/item/priority-label';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { DetailGrid } from '@/components/ui/detail-grid';
import { FormField } from '@/components/ui/form-field';
import { Stack } from '@/components/ui/stack';
import { TextField } from '@/components/ui/text-field';
import { ValueMenu } from '@/components/ui/value-menu';
import type { FetchIds } from '@/lib/item-ids';
import type { ItemPatch } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { ParentField, type ParentValue } from './parent-field';
import { RelationField } from './relation-field';
import { linkValues, type LinkSource } from './relation-model';
import { TagPicker } from './tag-picker';

export type ItemFormFieldsProps = {
  /** The values the form shows: what is stored with the person's changes on top. */
  values: { title: string; type: string; priority: string; tags: readonly string[] };
  /** With it the form has a Status field (a new item; the status of an item that exists changes in the head of its drawer). */
  status?: string;
  /** The parent the form shows, or `null`. */
  parent: ParentValue | null;
  /** Why the shown parent does not fit, or the server's refusal of it. */
  parentError?: string;
  /** The item the parent is for (or the type of a new item): the parent picker lists only items that may hold it. */
  parentFor: ParentFor;
  /** The tags a person may add: the tags of the store, sorted. */
  tagOptions: readonly string[];
  /** One change of a field, as a patch (`{ title }`, `{ addTags }`, `{ parent }`; an empty `parent` or `priority` clears it). */
  onChange: (patch: ItemPatch) => void;
  /** A new parent, created on Save, of the first eligible type; without it the parent is picked among the existing items only. */
  onCreateParent?: (title: string, type: string) => void;
  /** The links, "Blocked by" and "Blocking", under Parent; a change is an `{ addBlockedBy }` or `{ removeBlocking }` patch. */
  links?: LinkSource;
  /** The description (`DescriptionField`): in the column of the title. */
  description?: ReactNode;
  /** The extra keys (`ExtraKeysField`), under the links. */
  extraKeys?: ReactNode;
  /** Why the fields cannot change now (a conflict, a paused connection), or `null`: they keep their values and are off. */
  disabled?: string | null;
  /** A save runs: the links cannot change. */
  saving?: boolean;
  /** The values came back after the page ended: the cursor stands behind the title, which is not selected. */
  restored?: boolean;
  /** Replaces the query of the parent picker (a story answers it). */
  fetchIds?: FetchIds;
};

/**
 * The fields of an item form: the title and the description, and beside them (in one column when narrow) type, priority, tags, parent,
 * the links and what the host adds. It holds no write and no form: the host wraps it in a `Form`, gives the values and takes each change.
 * The edit form and the form of a new item are both made of it.
 */
export function ItemFormFields({ values, status, parent, parentError, parentFor, tagOptions, onChange, onCreateParent, links, description, extraKeys, disabled = null, saving = false, restored = false, fetchIds }: ItemFormFieldsProps) {
  const workflow = useWorkflow();
  const type = workflow.type(values.type);
  const link = links && { ...links, ...linkValues(links) };
  const linksOff = disabled !== null || saving;
  return (
    <DetailGrid
      lead={
        <FormField label="Title">
          {({ id }) => <TextField id={id} autoFocus caretAtEnd={restored} value={values.title} disabled={disabled !== null} onValueChange={(title) => onChange({ title })} />}
        </FormField>
      }
      side={
        <Stack gap={4}>
          <FormField label="Type">
            <ValueMenu
              field="Type"
              appearance="outline"
              value={values.type}
              choices={workflow.types.map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))}
              disabled={disabled}
              onPick={(next) => onChange({ type: next })}
            >
              <TypeGlyph type={values.type} />
              {type.name}
            </ValueMenu>
          </FormField>
          {status !== undefined && (
            <FormField label="Status">
              <ValueMenu
                field="Status"
                appearance="outline"
                value={status}
                choices={workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))}
                disabled={disabled}
                onPick={(next) => onChange({ status: next })}
              >
                <StatusLabel status={status} />
              </ValueMenu>
            </FormField>
          )}
          <FormField label="Priority">
            <ValueMenu
              field="Priority"
              appearance="outline"
              value={values.priority}
              choices={[...workflow.priorities.map((entry) => ({ value: entry.name, label: entry.name })), { value: '', label: 'No priority' }]}
              disabled={disabled}
              onPick={(next) => onChange({ priority: next })}
            >
              {values.priority ? <PriorityLabel priority={values.priority} salient /> : 'No priority'}
            </ValueMenu>
          </FormField>
          <FormField label="Tags">
            <TagPicker tags={values.tags} options={tagOptions} disabled={disabled !== null} onPick={onChange} />
          </FormField>
          <FormField label="Parent">
            <ParentField
              parent={parent}
              error={parentError}
              parentFor={parentFor}
              disabled={disabled !== null}
              fetchIds={fetchIds}
              onPick={(id) => onChange({ parent: id })}
              onRemove={() => onChange({ parent: '' })}
              onCreate={onCreateParent}
            />
          </FormField>
          {link && (
            <RelationField
              label="Blocked by"
              item={link.item}
              value={link.blockedBy}
              error={link.refused === 'blockedBy' ? link.refusal! : undefined}
              loadError={link.loadError}
              disabled={linksOff}
              fetchIds={fetchIds}
              onAdd={(id) => onChange({ addBlockedBy: [id] })}
              onRemove={(id) => onChange({ removeBlockedBy: [id] })}
            />
          )}
          {link && (
            <RelationField
              label="Blocking"
              item={link.item}
              value={link.blocking}
              error={link.refused === 'blocking' ? link.refusal! : undefined}
              loadError={link.loadError}
              disabled={linksOff}
              fetchIds={fetchIds}
              onAdd={(id) => onChange({ addBlocking: [id] })}
              onRemove={(id) => onChange({ removeBlocking: [id] })}
            />
          )}
          {extraKeys}
        </Stack>
      }
      main={description}
      fill
    />
  );
}
