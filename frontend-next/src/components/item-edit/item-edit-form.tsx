import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Text } from '@/components/ui/text';
import { formState, type FormFacts } from './form-state';
import { ItemFormFields, type ItemFormFieldsProps } from './item-form-fields';

export type ItemEditFormProps = Omit<ItemFormFieldsProps, 'saving' | 'onCreateParent'> & {
  /** A new parent, created on Save, of the first eligible type. */
  onCreateParent: (title: string, type: string) => void;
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
};

const CALM: Omit<FormFacts, 'titleEmpty'> = { reason: null, saving: false, refused: false, dirty: false, saved: false };

/**
 * The form of an item (owner pick D): the fields of `ItemFormFields`. From a wide container the title
 * and the description stand left and the other fields right, else all in one column in that order. The foot, which stays in view, holds one
 * line that says how the form stands, Cancel and Save (the filled button). It holds no write: the host gives the values, takes each change
 * and saves all of them as one write.
 */
export function ItemEditForm({ banner, bannerFocus, facts = CALM, onShowMessage, onSaveStay, edge, onSave, onCancel, ...fields }: ItemEditFormProps) {
  const state = formState({ ...facts, titleEmpty: fields.values.title.trim() === '' });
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
      <ItemFormFields {...fields} saving={facts.saving} restored={facts.restored} />
    </Form>
  );
}
