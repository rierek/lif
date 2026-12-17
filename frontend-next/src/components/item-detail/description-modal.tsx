import type { RefObject } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { GatedMarkdown } from './gated-markdown';

/** The whole description in a wide dialog with a reading width. Loaded on the first click of "Read full description". */
export default function DescriptionModal({
  title,
  source,
  loaded,
  onLoad,
  onClose,
  returnTo
}: {
  title: string;
  source: string;
  loaded: ReadonlySet<string>;
  onLoad: (key: string) => void;
  onClose: () => void;
  returnTo: RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`${title}: description`} size="lg" finalFocus={returnTo}>
      <div className="mx-auto max-w-[80ch]">
        <GatedMarkdown source={source} loaded={loaded} onLoad={onLoad} />
      </div>
    </Dialog>
  );
}
