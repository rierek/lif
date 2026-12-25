import type { ReactNode } from 'react';
import type { ParentFor } from '@/components/item-picker/parent-picker';
import { PriorityLabel } from '@/components/item/priority-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { DetailGrid } from '@/components/ui/detail-grid';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ValueMenu } from '@/components/ui/value-menu';
import type { FetchIds } from '@/lib/item-ids';
import type { ItemPatch } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { formState, type FormFacts } from './form-state';
import { ParentField, type ParentValue } from './parent-field';
import { RelationField } from './relation-field';
import { linkValues, type LinkSource } from './relation-model';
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
  /** The links, "Blocked by" and "Blocking", under Parent; a change is an `{ addBlockedBy }` or `{ removeBlocking }` patch. */
  links?: LinkSource;
  /** The description (`DescriptionField`): in the column of the title. */
  description?: ReactNode;
  /** The extra keys (`ExtraKeysField`), under Parent. */
  extraKeys?: ReactNode;
  /** What stands above the fields: the conflict banner, the message of a refused write. */
  banner?: ReactNode;
  /** A new number brings the banner into view and focuses it. */
  bannerFocus?: number;
  /** What the state line at the foot and Save go by, beside the title. */
  facts?: Omit<FormFacts, 'titleEmpty'>;
  /** The link "Show message" of the state line. */
  onShowMessage?: () => void;
  /** Mod+S: save and keep the form open. */
  onSaveStay?: () => void;
  /** Why the fields cannot change now (a conflict, a paused connection), or `null`: they keep their values and are off. Save goes by `facts`. */
  disabled?: string | null;
  /** The scroll box of the form: the docked side sheet or a sheet at the edge of the screen. */
  edge?: 'docked' | 'edge';
  /** Save, or Enter in the title. */
  onSave: () => void;
  /** Cancel, or Escape in the form. */
  onCancel: () => void;
  /** Replaces the query of the parent picker (a story answers it). */
  fetchIds?: FetchIds;
};

const CALM: Omit<FormFacts, 'titleEmpty'> = { reason: null, saving: false, refused: false, dirty: false, saved: false };

/**
 * The form of an item (owner pick D): title, type, priority, tags, parent and the description. From a wide container the title
 * and the description stand left and the other fields right, else all in one column in that order. The foot, which stays in view, holds one
 * line that says how the form stands, Cancel and Save (the filled button). It holds no write: the host gives the values, takes each change
 * and saves all of them as one write, so a New item form can use it too.
 */
export function ItemEditForm({ values, parent, parentFor, tagOptions, onChange, onCreateParent, links, description, extraKeys, banner, bannerFocus, facts = CALM, onShowMessage, onSaveStay, disabled = null, edge, onSave, onCancel, fetchIds }: ItemEditFormProps) {
  const workflow = useWorkflow();
  const type = workflow.type(values.type);
  const state = formState({ ...facts, titleEmpty: values.title.trim() === '' });
  const link = links && { ...links, ...linkValues(links) };
  const linksOff = disabled !== null || facts.saving;
  return (
    <Form
      label="Edit item"
      edge={edge}
      onSubmit={onSave}
      onEscape={onCancel}
      message={banner}
      messageFocus={bannerFocus}
      onSaveKey={
        onSaveStay &&
        (() => {
          if (!state.saveOff) onSaveStay();
        })
      }
      status={
        <>
          <Text variant="meta">{state.line}</Text>
          {state.message && (
            <Button appearance="link" onClick={onShowMessage}>
              Show message
            </Button>
          )}
        </>
      }
      actions={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" appearance="primary" disabled={state.saveOff}>
            Save
          </Button>
        </>
      }
    >
      <DetailGrid
        lead={
          <FormField label="Title">
            {({ id }) => <TextField id={id} autoFocus value={values.title} disabled={disabled !== null} onValueChange={(title) => onChange({ title })} />}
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
    </Form>
  );
}
