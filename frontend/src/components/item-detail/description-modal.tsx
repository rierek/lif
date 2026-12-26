import { useRef, type ReactNode, type RefObject } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { GatedMarkdown, type ItemLinks } from './gated-markdown';

type DescriptionModalProps = {
  /** The title of the item; the dialog is named "<title>: description". */
  title: string;
  /** The Markdown of the description. */
  source: string;
  /** The addresses of the embeds a person loaded, shared with the preview. */
  loaded: ReadonlySet<string>;
  /** Loads one embed. */
  onLoad: (key: string) => void;
  /** Turns item IDs of the text into links; a plain click closes the dialog, then opens the item. */
  itemLinks?: ItemLinks;
  /** A click on a task box, with the offset of its marker in `source`; without it the boxes are off. */
  onTaskToggle?: (from: number) => void;
  /** What the host has to say at the task boxes, under the text. */
  note?: ReactNode;
  /** Called when the dialog closes (Escape, the close button, a click outside, a click on an item link). */
  onClose: () => void;
  /** Where the focus returns on close: the button that opened it. */
  returnTo: RefObject<HTMLElement | null>;
};

/** The whole description in a wide dialog with a reading width. Loaded on the first click of "Read full description". */
export function DescriptionModal({ title, source, loaded, onLoad, itemLinks, onTaskToggle, note, onClose, returnTo }: DescriptionModalProps) {
  // A click on an item link leaves for that item: the focus is the opened item's, not the button's.
  const leaving = useRef(false);
  const links = itemLinks && {
    ...itemLinks,
    nav: {
      href: itemLinks.nav.href,
      open: (id: string) => {
        leaving.current = true;
        onClose();
        itemLinks.nav.open(id);
      }
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`${title}: description`} size="lg" finalFocus={() => (leaving.current ? false : returnTo.current)}>
      <GatedMarkdown headingsUnder={2} source={source} loaded={loaded} onLoad={onLoad} itemLinks={links} onTaskToggle={onTaskToggle} readingWidth />
      {note}
    </Dialog>
  );
}
