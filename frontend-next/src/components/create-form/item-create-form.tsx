import { useId, useState, type ReactNode } from 'react';
import { ItemFormFields, type ItemFormFieldsProps } from '@/components/item-edit/item-form-fields';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { createState, type CreateFacts } from './create-state';

export type ItemCreateFormProps = Omit<ItemFormFieldsProps, 'values' | 'status' | 'saving' | 'onCreateParent' | 'disabled' | 'parentFor'> & {
  /** The values of the new item, its status among them. */
  values: ItemFormFieldsProps['values'] & { status: string };
  /** The name of the form: "New item" or "New child". */
  label: string;
  /** The ID prefix as typed; empty means the prefix of the project. It stands under "More". */
  prefix: string;
  /** The prefix box changed. */
  onPrefixChange: (prefix: string) => void;
  /** The server's refusal of the prefix. */
  prefixError?: string;
  /** What the state line at the foot and Create go by, beside the title. */
  facts?: Omit<CreateFacts, 'titleEmpty'>;
  /** What stands above the fields: the message of a create that failed. */
  banner?: ReactNode;
  /** A new number brings the message into view and focuses it. */
  bannerFocus?: number;
  /** The link "Show message" of the state line. */
  onShowMessage?: () => void;
  /** The scroll box of the form: the docked side sheet or a sheet at the edge of the screen. */
  edge?: 'docked' | 'edge';
  /** Enter in the title, Mod+S, or "Create". */
  onSubmit: () => void;
  /** "Create again", the one way to a second try after a missing answer. */
  onCreateAgain: () => void;
  /** Cancel, or Escape in the form. */
  onCancel: () => void;
  /** The box "Create another" is ticked: after the create the form stays for the next item. */
  another: boolean;
  /** The box was ticked or unticked. */
  onAnotherChange: (another: boolean) => void;
  /** The item created just before: the line above the fields names it, and announces it. */
  created?: { id: string; title: string };
  /** The ID in that line. */
  onOpenCreated?: () => void;
  /** A new number mounts the fields anew, with the focus in the title. */
  round?: number;
};

const CALM: Omit<CreateFacts, 'titleEmpty'> = { connection: null, sending: false, unanswered: false, refused: false };

/**
 * The form of a new item: the fields of the edit form (`ItemFormFields`) with Status, the ID prefix under "More", and a foot with the
 * state line, "Create another", Cancel and "Create". It holds no write: the host gives the values, takes each change and creates the item with them.
 */
export function ItemCreateForm({ label, prefix, onPrefixChange, prefixError, facts = CALM, banner, bannerFocus, onShowMessage, edge, onSubmit, onCreateAgain, onCancel, another, onAnotherChange, created, onOpenCreated, round, extraKeys, ...fields }: ItemCreateFormProps) {
  // The round "More" was opened in: a new form has it closed.
  const [openedIn, setOpenedIn] = useState<number | null | undefined>(null);
  const errorId = useId();
  const state = createState({ ...facts, titleEmpty: fields.values.title.trim() === '' });
  const open = openedIn === round || prefix !== '' || prefixError !== undefined;
  return (
    <Form
      label={label}
      edge={edge}
      onSubmit={onSubmit}
      onEscape={onCancel}
      onSaveKey={onSubmit}
      message={banner}
      messageFocus={bannerFocus}
      notice={
        created ? (
          <Text variant="meta">
            Created{' '}
            <Button appearance="link" onClick={onOpenCreated}>
              {created.id}
            </Button>{' '}
            “{created.title}”
          </Text>
        ) : null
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
          <Checkbox checked={another} onCheckedChange={onAnotherChange} disabled={facts.sending}>
            Create another
          </Checkbox>
          {/* One pair: where the foot wraps, the box goes above both. */}
          <Stack direction="row" gap={2}>
            <Button onClick={onCancel}>Cancel</Button>
            <Button type={state.again ? 'button' : 'submit'} onClick={state.again ? onCreateAgain : undefined} appearance="primary" disabled={state.off}>
              {state.again ? 'Create again' : 'Create'}
            </Button>
          </Stack>
        </>
      }
    >
      <ItemFormFields
        restored={facts.restored}
        key={round}
        {...fields}
        status={fields.values.status}
        parentFor={{ type: fields.values.type }}
        disabled={facts.sending ? 'The item is being created.' : null}
        extraKeys={
          <Stack gap={4}>
            {extraKeys}
            <Stack gap={2} align="start">
              <Button appearance="link" aria-expanded={open} onClick={() => setOpenedIn(open ? null : round)}>
                More
              </Button>
              {open && (
                <FormField label="ID prefix">
                  {({ id }) => <TextField id={id} aria-describedby={prefixError ? errorId : undefined} aria-invalid={prefixError !== undefined || undefined} placeholder="Project default" value={prefix} disabled={facts.sending} onValueChange={onPrefixChange} />}
                </FormField>
              )}
              {prefixError && (
                <Text variant="meta" tone="danger" id={errorId}>
                  {prefixError}
                </Text>
              )}
            </Stack>
          </Stack>
        }
      />
    </Form>
  );
}
