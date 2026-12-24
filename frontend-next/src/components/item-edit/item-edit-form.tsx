import type { ReactNode } from 'react';
import type { ParentFor } from '@/components/item-picker/parent-picker';
import { PriorityLabel } from '@/components/item/priority-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ValueMenu } from '@/components/ui/value-menu';
import type { FetchIds } from '@/lib/item-ids';
import type { ItemPatch } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { ParentField, type ParentValue } from './parent-field';
import { TagPicker } from './tag-picker';

export type ItemEditFormProps = {
  /** The values the form shows: what is stored with the person's changes on top. */
  values: { title: string; type: string; priority: string; tags: readonly string[] };
  /** The parent the form shows, or `null`. */
  parent: ParentValue | null;
  /** The item the parent is for (or the type of a new item): the parent picker lists only items that may hold it. */
  parentFor: ParentFor;
  /** The tags a person may add: the tags of the store, sorted. */
  tagOptions: readonly string[];
  /** One change of a field, as a patch (`{ title }`, `{ addTags }`, `{ parent }`; an empty `parent` or `priority` clears it). */
  onChange: (patch: ItemPatch) => void;
  /** A new parent, created on Save, of the first eligible type. */
  onCreateParent: (title: string, type: string) => void;
  /** What stands above the fields: the conflict banner, the message of a refused write. */
  banner?: ReactNode;
  /** Why the fields cannot change now (a conflict, a paused connection), or `null`: they keep their values and are off. */
  disabled?: string | null;
  /** A save runs: Save is off. */
  saving?: boolean;
  /** The scroll box of the form: the docked side sheet or a sheet at the edge of the screen. */
  edge?: 'docked' | 'edge';
  /** Save, or Enter in the title. */
  onSave: () => void;
  /** Cancel, or Escape in the form. */
  onCancel: () => void;
  /** Replaces the query of the parent picker (a story answers it). */
  fetchIds?: FetchIds;
};

/**
 * The form of an item (owner pick D): title, type, priority, tags, parent and a place for the description, with Save (the filled button,
 * off while the title is blank) and Cancel at the foot, which stays in view. It holds no write: the host gives the values, takes each change
 * and saves all of them as one write, so a New item form can use it too.
 */
export function ItemEditForm({ values, parent, parentFor, tagOptions, onChange, onCreateParent, banner, disabled = null, saving = false, edge, onSave, onCancel, fetchIds }: ItemEditFormProps) {
  const workflow = useWorkflow();
  const type = workflow.type(values.type);
  return (
    <Form
      label="Edit item"
      edge={edge}
      onSubmit={onSave}
      onEscape={onCancel}
      actions={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" appearance="primary" disabled={disabled !== null || saving || values.title.trim() === ''}>
            Save
          </Button>
        </>
      }
    >
      {banner}
      <FormField label="Title">
        {({ id }) => <TextField id={id} autoFocus value={values.title} disabled={disabled !== null} onValueChange={(title) => onChange({ title })} />}
      </FormField>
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
          parentFor={parentFor}
          disabled={disabled !== null}
          fetchIds={fetchIds}
          onPick={(id) => onChange({ parent: id })}
          onRemove={() => onChange({ parent: '' })}
          onCreate={onCreateParent}
        />
      </FormField>
      <FormField label="Description">
        <Text variant="description">The description is edited in the file for now; its editor comes later.</Text>
      </FormField>
    </Form>
  );
}
