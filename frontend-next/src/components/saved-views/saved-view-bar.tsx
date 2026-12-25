import { useEffect, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

/** A framed button as high as a control, not 2 px higher: the title line keeps its height when the buttons come. */
const FRAMED = 'py-0';

export interface SavedViewBarProps {
  /** Phone width: what can be done with the view stands in a line below the title. */
  phone: boolean;
  /** The list differs from the open view: "Changed", Save, Save as new view and Discard. */
  changed: boolean;
  /** No view is open and the list differs from the plain list: "Save view". */
  unsaved: boolean;
  /** The name box stands in place of the buttons. */
  nameBox?: ReactNode;
  /** A save is under way. */
  pending: boolean;
  /** Why saving is off (no connection, read-only). */
  off: string | null;
  /** What the line must say under the title: a conflict, a refusal, values taken out of the view. */
  note: string | null;
  /** "Save": writes the list into the open view. */
  onSave: () => void;
  /** "Save view" or "Save as new view": asks for a name. */
  onName: () => void;
  /** "Discard": back to the saved query. */
  onDiscard: () => void;
}

/** What stands beside the name of the list: whether it changed and what can be done about it. */
export function SavedViewBar({ phone, changed, unsaved, nameBox, pending, off, note, onSave, onName, onDiscard }: SavedViewBarProps) {
  const disabled = pending || off !== null;
  // The bar loads with the first change: its live regions stand empty once, so what they then hold is announced.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const buttons = nameBox ? (
    nameBox
  ) : changed ? (
    <>
      <Button appearance="outline" className={FRAMED} disabled={disabled} onClick={onSave}>
        Save
      </Button>
      <Button data-opener disabled={off !== null} onClick={onName}>
        Save as new view
      </Button>
      <Button onClick={onDiscard}>Discard</Button>
    </>
  ) : (
    unsaved && (
      <Button data-opener appearance="outline" className={FRAMED} disabled={off !== null} onClick={onName}>
        Save view
      </Button>
    )
  );
  const actions = buttons && (
    <>
      {buttons}
      {!nameBox && off !== null && <Text variant="meta">{off}</Text>}
    </>
  );
  return (
    <>
      {/* "Changed" stands by the name, also before the phone's "Views", which comes first in the tab order. */}
      <span role="status" className={changed ? '-order-1 flex' : 'sr-only'}>
        {ready && changed && <Badge appearance="outline">Changed</Badge>}
      </span>
      {phone
        ? actions && <div className="order-2 flex basis-full flex-wrap items-center gap-2">{actions}</div>
        : // In a narrow title line the row of their own, under "New item" too; beside the drawer at 1024 closer set, so that all three fit.
          actions && (
            <span className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 @max-[32rem]:order-2 @max-[32rem]:basis-full @max-[20rem]:[&>button]:px-2">{actions}</span>
          )}
      <span role="status" className={note ? 'order-3 basis-full' : 'sr-only'}>
        {ready && note && <Text variant="meta">{note}</Text>}
      </span>
    </>
  );
}
