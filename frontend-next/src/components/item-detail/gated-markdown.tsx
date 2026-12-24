import { useMemo, type MouseEvent } from 'react';
import { MarkdownView } from '@/components/markdown/markdown';
import { gateRemote, REMOTE_PREFIX, remoteMedia } from './remote-media';

/** A longer body shows as plain text. */
const BODY_MAX = 30000;

const LABELS = {
  copyCode: 'Copy code',
  copied: 'Copied',
  tocTitle: 'Contents',
  diagramLoading: 'Drawing the diagram',
  diagramError: 'The diagram failed'
};

// The placeholder is a link of the text, drawn as a quiet button.
const PLACEHOLDER =
  "[&_a[href^='#remote_media_']]:my-1 [&_a[href^='#remote_media_']]:inline-flex [&_a[href^='#remote_media_']]:rounded-sm [&_a[href^='#remote_media_']]:border [&_a[href^='#remote_media_']]:border-border-strong [&_a[href^='#remote_media_']]:px-2 [&_a[href^='#remote_media_']]:py-0.5 [&_a[href^='#remote_media_']]:text-xs [&_a[href^='#remote_media_']]:text-text-muted [&_a[href^='#remote_media_']]:no-underline [&_a[href^='#remote_media_']]:hover:text-text";

// Headings of a description stay below the title of the item (16px): they structure the text, they do not compete with it.
const HEADINGS =
  '[&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_:is(h1,h2,h3,h4,h5,h6)]:leading-snug [&_:is(h1,h2)]:text-base [&_:is(h3,h4,h5,h6)]:text-sm';

/**
 * The Markdown of an item. An image, video or PDF from another origin does not load with the item: a placeholder with its host and a
 * "Load" button stands there, and one click loads that one embed (`loaded` holds the keys; `onLoad` adds one).
 */
type GatedMarkdownProps = {
  /** The Markdown. */
  source: string;
  /** The keys of the embeds a person loaded. */
  loaded: ReadonlySet<string>;
  /** Loads one embed: adds its key to `loaded`. */
  onLoad: (key: string) => void;
  /** A reading width (80ch), centred: the whole description in a wide dialog. */
  readingWidth?: boolean;
};

export function GatedMarkdown({ source, loaded, onLoad, readingWidth = false }: GatedMarkdownProps) {
  const media = useMemo(() => (source.length > BODY_MAX ? [] : remoteMedia(source, window.location.origin)), [source]);
  const text = useMemo(() => gateRemote(source, media, loaded), [source, media, loaded]);
  const click = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest(`a[href^="${REMOTE_PREFIX}"]`) : null;
    if (!link) return;
    event.preventDefault();
    const medium = media[Number(link.getAttribute('href')!.slice(REMOTE_PREFIX.length))];
    if (medium) onLoad(medium.key);
  };
  return (
    <MarkdownView
      value={text}
      labels={LABELS}
      maxLength={BODY_MAX}
      className={`${HEADINGS} ${PLACEHOLDER}${readingWidth ? ' mx-auto max-w-[80ch]' : ''}`}
      onClick={click}
    />
  );
}
