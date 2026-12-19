import type { RefObject } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { GatedMarkdown } from './gated-markdown';

type DescriptionModalProps = {
  /** The title of the item; the dialog is named "<title>: description". */
  title: string;
  /** The Markdown of the description. */
  source: string;
  /** The keys of the embeds a person loaded, shared with the preview. */
  loaded: ReadonlySet<string>;
  /** Loads one embed. */
  onLoad: (key: string) => void;
  /** Called when the dialog closes (Escape, the close button, a click outside). */
  onClose: () => void;
  /** Where the focus returns on close: the button that opened it. */
  returnTo: RefObject<HTMLElement | null>;
};

/** The whole description in a wide dialog with a reading width. Loaded on the first click of "Read full description". */
export function DescriptionModal({ title, source, loaded, onLoad, onClose, returnTo }: DescriptionModalProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`${title}: description`} size="lg" finalFocus={returnTo}>
      <GatedMarkdown source={source} loaded={loaded} onLoad={onLoad} readingWidth />
    </Dialog>
  );
}
