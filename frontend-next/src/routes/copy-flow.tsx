import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { createShortcutRegister } from '@/components/command-palette/shortcut-register';
import { CopyByHandDialog } from '@/components/item/copy-by-hand-dialog';
import { CopyHint } from '@/components/item/copy-hint';
import { Toast } from '@/components/ui/toast';
import { MESSAGES_ID } from '@/components/ui/toast-region';
import { CopyFormat, CopyTextDocument, ItemStateDocument } from '@/graphql/writes/generated';
import { targetAt } from '@/lib/action-target';
import { client } from '@/lib/client';
import { copyItems } from '@/lib/copy';
import { formatsFor } from '@/lib/copy-formats';
import { formatName, type CopyId } from '@/lib/interaction-core';
import { liveStore } from '@/lib/live-store';
import { shortTitle } from '@/lib/palette';
import { apiUrl } from '@/lib/paths';
import { parseSearch } from '@/lib/view-url';
import { workflowStore } from '@/lib/workflow';

/** What the server renders for each format; the address is the web UI's own. */
const FORMATS: Record<Exclude<CopyId, 'copy.link'>, CopyFormat> = {
  'copy.item': CopyFormat.Full,
  'copy.meta': CopyFormat.Meta,
  'copy.toc': CopyFormat.Toc,
  'copy.line': CopyFormat.Line,
  'copy.children': CopyFormat.List,
  'copy.children-full': CopyFormat.ListFull
};

/** How a message names what was copied of one item (`title` in quotes, or its ID); the children formats count (`withChildren`). */
const NAMED: Record<Exclude<CopyId, 'copy.children' | 'copy.children-full'>, (title: string) => string> = {
  'copy.item': (title) => `the item ${title}`,
  'copy.meta': (title) => `the front matter of ${title}`,
  'copy.toc': (title) => `the front matter and outline of ${title}`,
  'copy.line': (title) => `the ID and title of ${title}`,
  'copy.link': (title) => `the address of ${title}`
};

/** A server that says nothing for this long did not answer. */
const ANSWER_MS = 10_000;
const NO_ANSWER = 'The server did not answer';

/** The text of one Copy: the server renders it (the same as the TUI yank), only the address is made here. */
export async function copyText(ids: readonly string[], format: CopyId): Promise<string> {
  if (format === 'copy.link') {
    const { rows } = liveStore.getSnapshot();
    // An item the list does not hold may be archived: its address still opens it.
    for (const id of ids.filter((id) => !rows.has(id))) {
      const { item } = await answered(client.query(ItemStateDocument, { id }, { requestPolicy: 'network-only' }).toPromise());
      if (!item) throw new Error(`${id}: item not found`);
    }
    return ids.map((id) => apiUrl(`items?item=${encodeURIComponent(id)}`)).join('\n');
  }
  return (await answered(client.query(CopyTextDocument, { ids: [...ids], format: FORMATS[format] }, { requestPolicy: 'network-only' }).toPromise())).copyText;
}

/** The data of a query, or the reason there is none: the server's words, or that it did not answer in time. */
async function answered<Data>(query: Promise<{ data?: Data; error?: { graphQLErrors: readonly { message: string }[] } }>): Promise<Data> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(NO_ANSWER)), ANSWER_MS)));
  const { data, error } = await Promise.race([query, late]).finally(() => clearTimeout(timer));
  if (error || !data) throw new Error(error?.graphQLErrors[0]?.message ?? NO_ANSWER);
  return data;
}

type Chord = { of: string; formats: readonly { second: string; label: string }[] };
type State = { chord?: Chord; said?: { text: string; count: number }; manual?: { text: string; what: string } };

let state: State = {};
let said = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};
const say = (text: string) => set({ said: { text, count: ++said } });

/** The titles named so far: an item deleted meanwhile is still called by its own. */
const titles = new Map<string, string>();

/** The title of an item in quotes, or its ID when neither the list nor an earlier naming holds it. */
function named(id: string): string {
  const title = liveStore.getSnapshot().rows.get(id)?.title;
  if (title !== undefined) titles.set(id, `“${shortTitle(title)}”`);
  return titles.get(id) ?? id;
}

/** Why there is no text, in a sentence: a gone item by its title, else what the server or the browser said. */
function failure(error: unknown): string {
  const { message } = error as Error;
  const gone = /^(.+): item not found$/.exec(message)?.[1];
  return gone ? `${named(gone)} is gone` : message.replace(/\.$/, '');
}

/**
 * "“Alpha” with 2 open children (1 done left out)". The open ones are the lines of the overview in `text`, so the count is
 * what was copied; the done ones are those the page knows and the overview does not name (the page may be behind).
 */
function withChildren(id: string, text: string, full: boolean): string {
  const open = text.split('\n## ')[0]!.split('\n  +-- ').length - 1;
  const workflow = workflowStore.getSnapshot();
  let done = 0;
  for (const row of liveStore.getSnapshot().rows.values()) if (row.parentId === id && workflow.status(row.status).archive && !text.includes(`\n  +-- ${row.id} - `)) done++;
  return `${named(id)} with ${open || 'no'} open ${open === 1 ? 'child' : 'children'}${full ? ' in full' : ''}${done ? ` (${done} done left out)` : ''}`;
}

/** "the front matter of “Alpha”", "the ID and title of 3 items". */
function whatOf(ids: readonly string[], format: CopyId, text: string): string {
  if (ids.length > 1) return `${format === 'copy.link' ? 'the addresses' : 'the ID and title'} of ${ids.length} items`;
  if (format === 'copy.children' || format === 'copy.children-full') return withChildren(ids[0]!, text, format === 'copy.children-full');
  return NAMED[format](named(ids[0]!));
}

/**
 * Says how a copy ended: the message, or the text to copy by hand when the browser refused the clipboard. A copy that a
 * newer one has `superseded` ends without a word.
 */
export async function report(ids: readonly string[], format: CopyId, text: Promise<string>, written: Promise<void>, superseded: () => boolean): Promise<void> {
  // Named at the press: by the time the answer is here, an item may be gone.
  ids.forEach(named);
  let value: string | undefined;
  let what = '';
  try {
    value = await text;
    what = whatOf(ids, format, value);
    await written;
    if (!superseded()) say(`Copied ${what}.`);
  } catch (error) {
    if (superseded()) return;
    if (value === undefined) say(`Could not copy: ${failure(error)}. The clipboard is unchanged.`);
    else set({ said: undefined, manual: { text: value, what } });
  }
}

let cancel = () => {};

/** `y`: waits for the second key on the item in front of the person. */
export function startChord(): boolean {
  cancel();
  // Pressed before this code was there: meanwhile the person may type somewhere.
  if (document.activeElement?.matches('input:not([type="checkbox"]), textarea, [contenteditable="true"]')) return false;
  const open = parseSearch(location.search).item as string[] | undefined;
  const target = targetAt(document.activeElement, open, liveStore.getSnapshot().rows);
  if (target.kind === 'none') {
    say('Open or check an item to copy it.');
    return false;
  }
  const ids = target.kind === 'item' ? [target.id] : target.ids;
  const entries = formatsFor(ids).map((format) => ({ id: format.id, label: formatName(format.label), second: format.keys[0].slice(2), off: format.off }));
  const register = createShortcutRegister(
    entries.map((entry) => ({
      id: entry.id,
      keys: entry.second,
      // The key of a format that is off does nothing; the hint says why and waits.
      run: () => {
        if (entry.off) return;
        cancel();
        copyItems(ids, entry.id);
      }
    }))
  );
  const key = (event: KeyboardEvent) => {
    if (['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(event.key)) return;
    // A held `y` is not the second one.
    if (event.repeat) {
      event.preventDefault();
      return event.stopPropagation();
    }
    if (register.handle(event)) return event.stopPropagation();
    cancel();
    // Another letter and Escape only cancel; Tab, the arrows and a key with Ctrl or Cmd still do their own.
    if (!event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'Escape' || event.key.length === 1)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const away = () => cancel();
  cancel = () => {
    cancel = () => {};
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('focusin', away, true);
    window.removeEventListener('pointerdown', away, true);
    window.removeEventListener('blur', away);
    set({ chord: undefined });
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('focusin', away, true);
  window.addEventListener('pointerdown', away, true);
  window.addEventListener('blur', away);
  // The message of an earlier copy would stand on the hint.
  set({ said: undefined, chord: { of: ids.length > 1 ? `${ids.length} items` : named(ids[0]!), formats: entries } });
  return true;
}

/** What Copy shows over any page: the second keys, the message, the text to copy by hand. */
export function CopyHost() {
  const { chord, said: message, manual } = useSyncExternalStore(subscribe, () => state);
  const region = document.getElementById(MESSAGES_ID);
  return (
    <>
      {chord && region && createPortal(<CopyHint formats={chord.formats} of={chord.of} />, region)}
      {message && <Toast key={message.count} message={message.text} onDismiss={() => set({ said: undefined })} />}
      {manual && <CopyByHandDialog open text={manual.text} what={manual.what} onClose={() => set({ manual: undefined })} />}
    </>
  );
}
