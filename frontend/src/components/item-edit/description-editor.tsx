import { useMemo } from 'react';
import { remoteRenderer } from '@/components/item-detail/gated-markdown';
import { EDITOR_LABELS } from '@/components/item-editor/editor-labels';
import { MarkdownEditor, type MarkdownLinkSource } from '@/components/markdown-editor/markdown-editor';

export type DescriptionEditorProps = {
  /** The Markdown, with LF line breaks. */
  value: string;
  /** The text after an edit of the person. */
  onChange: (markdown: string) => void;
  /** The text stays and can be selected, but takes no typing. */
  disabled: boolean;
  /** The id of the hint under the box. */
  describedBy: string;
  /** What `[[` lists for the typed text. */
  search: MarkdownLinkSource['search'];
  /** The remote media the person loaded, by address. */
  loaded: ReadonlySet<string>;
  /** One more remote address to load, asked by its button. */
  onLoad: (key: string) => void;
  /** Sizes the box. */
  className?: string;
};

/**
 * The editor of a description, the chunk that loads when a form opens: the FEK Markdown editor with the lif labels, the item links
 * of `[[` and the remote media gate of the read view. It takes no media adapter, so pasted files are ignored.
 */
export function DescriptionEditor({ value, onChange, disabled, describedBy, search, loaded, onLoad, className }: DescriptionEditorProps) {
  const renderMedia = useMemo(() => remoteRenderer(loaded, onLoad), [loaded, onLoad]);
  return (
    <MarkdownEditor
      aria-label="Description"
      aria-describedby={describedBy}
      placeholder="Write the description. / inserts a block, [[ links an item."
      value={value}
      onChange={onChange}
      disabled={disabled}
      labels={EDITOR_LABELS}
      renderMedia={renderMedia}
      links={{ search }}
      className={className}
    />
  );
}
