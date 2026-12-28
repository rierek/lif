import { useEffect, useId, useState, type ComponentType, type KeyboardEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import type { DescriptionEditorProps } from './description-editor';

// The editor is a chunk of its own that only an open form asks for. Until it is there, and when it does not load, the same text stands in
// a plain text area, so nothing typed waits for it.
let editor: ComponentType<DescriptionEditorProps> | undefined;
const loadEditor = () => import('./description-editor').then((module) => (editor = module.DescriptionEditor));

// The box: beside the fields it fills the height the form leaves (`--main-h`), at least 16rem; in one column it grows with its text from
// 8rem to half the screen, then scrolls inside. CodeMirror's own styles are in no CSS layer, so these rules are important.
const EDITOR_BOX = [
  'flex min-h-0 min-w-0 flex-col [&>div]:min-w-0 @columns:min-h-64 @columns:flex-1 [&>div:last-of-type]:min-h-0 [&>div:last-of-type]:flex-1',
  '[&_.cm-editor]:max-h-[50dvh]! [&_.cm-editor]:min-h-32! @columns:[&_.cm-editor]:max-h-none!',
  // Beside the fields the text takes what the toolbar leaves, by flex and not by percent: Safari counts a percent from the whole box.
  '@columns:[&>div:last-of-type]:flex @columns:[&>div:last-of-type]:flex-col @columns:[&_.cm-editor]:flex-1 @columns:[&_.cm-scroller]:min-h-0 @columns:[&_.cm-scroller]:flex-1',
  '[&_.cm-scroller]:overflow-auto!',
  // On a phone the toolbar is one row that scrolls sideways, with buttons a finger can hit.
  'max-md:[&_[role=toolbar]]:flex-nowrap max-md:[&_[role=toolbar]]:overflow-x-auto [&_[role=toolbar]>*]:shrink-0',
  // Its right edge fades, so a row that goes on never looks complete; the room at its end lets the last button clear the fade.
  'max-md:[&_[role=toolbar]]:pr-16 max-md:[&_[role=toolbar]]:scroll-pr-16 max-md:[&_[role=toolbar]]:[mask-image:linear-gradient(to_left,transparent,var(--text)_4rem)]',
  'pointer-coarse:[&_[role=toolbar]_button]:min-h-11 pointer-coarse:[&_[role=toolbar]_button]:min-w-11',
  // The ID and status under a title of the `[[` list never break inside a word.
  '[&_.cm-completionDetail]:whitespace-nowrap'
].join(' ');
const TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[( |x|X)\]/gm;

/** The line under the box: what the text is, and how many of its tasks are done. */
export function describeText(text: string): string {
  const tasks = [...text.matchAll(TASK)];
  if (tasks.length === 0) return 'Markdown';
  return `Markdown · ${tasks.length} task${tasks.length === 1 ? '' : 's'}, ${tasks.filter((task) => task[1] !== ' ').length} done`;
}

export type DescriptionFieldProps = Omit<DescriptionEditorProps, 'value' | 'describedBy' | 'className'> & {
  /** The text in the box; `null` while the text of the item is not loaded. */
  value: string | null;
  /** Why the text of the item did not load, and how to try again. */
  error?: string;
  /** "Try again" after a text that did not load. */
  onRetry: () => void;
  /** The editor shows `value`: after a text from disk replaced the draft, the host must know it is on screen. */
  onShown: (value: string) => void;
};

/**
 * The description in the edit form: its label, the Markdown editor, which loads when the form opens, and a line that counts the tasks.
 * Escape in the box never reaches the form or the drawer. It holds no draft: the host gives the text and takes each change.
 */
export function DescriptionField({ value, error, onRetry, onShown, onChange, disabled, ...editing }: DescriptionFieldProps) {
  const labelId = useId();
  const hintId = useId();
  const [Editor, setEditor] = useState(() => editor);
  const [failed, setFailed] = useState(false);
  // The person types into the plain text area while the editor arrives: it takes over once they leave the box.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (Editor) return;
    loadEditor().then(
      (loaded) => setEditor(() => loaded),
      () => setFailed(true)
    );
  }, [Editor]);
  useEffect(() => {
    if (value !== null) onShown(value);
  }, [value, Editor, held]); // eslint-disable-line react-hooks/exhaustive-deps -- once per text on screen
  const Shown = held ? undefined : Editor;

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-base-ui-swipe-ignore
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-1"
      onKeyDown={(event: KeyboardEvent) => {
        // The editor's own Escape (a list, a menu, leaving Tab's indent) has run by now; the form and the drawer do not get it.
        if (event.key === 'Escape') event.stopPropagation();
      }}
    >
      <Text variant="label" id={labelId}>
        Description
      </Text>
      {value === null ? (
        error === undefined ? (
          <Text variant="meta">Loading the text</Text>
        ) : (
          <>
            <Alert>The description could not be loaded: {error}</Alert>
            <Button appearance="outline" onClick={onRetry} className="justify-self-start self-start">
              Try again
            </Button>
          </>
        )
      ) : Shown ? (
        <Shown value={value} onChange={onChange} disabled={disabled} describedBy={hintId} className={EDITOR_BOX} {...editing} />
      ) : (
        <TextField
          fill
          aria-label="Description"
          aria-describedby={hintId}
          disabled={disabled}
          value={value}
          onValueChange={onChange}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        />
      )}
      {value !== null && (
        <Text variant="meta" id={hintId}>
          {describeText(value)}
          {Shown && <span className="pointer-coarse:hidden"> · In a list Tab indents; press Escape, then Tab to leave the text.</span>}
        </Text>
      )}
      {value !== null && !Shown && <Text variant="meta">{failed ? 'The editor could not be loaded. This is the plain text.' : 'Loading the editor'}</Text>}
    </div>
  );
}
