import { createContext, use, useMemo, useRef, type MouseEvent } from 'react';
import { MarkdownFigure, MarkdownView, type MarkdownAutoLink, type MarkdownMediaRenderer } from '@/components/markdown/markdown';
import { markdownClasses } from '@/components/markdown/markdown-format';
import type { MediaKind } from '@/components/media/media-kind';
import { Button } from '@/components/ui/button';
import { refLink, refPattern, refTokens } from '@/lib/item-refs';
import type { Row } from '@/lib/live-store';
import type { ItemNav } from './item-link';
import { remoteHost } from './remote-media';

/** A longer body shows as plain text. */
const BODY_MAX = 30000;

const LABELS = {
  copyCode: 'Copy code',
  copied: 'Copied',
  tocTitle: 'Contents',
  diagramLoading: 'Drawing the diagram',
  diagramError: 'The diagram failed'
};

const WORD: Record<MediaKind, string> = { image: 'image', video: 'video', pdf: 'PDF' };

// Headings of a description stay below the title of the item (16px): they structure the text, they do not compete with it.
const HEADINGS =
  "[&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_:is(h1,h2,h3,h4,h5,h6)]:leading-snug [&_:is([data-level='1'],[data-level='2'])]:text-base [&_:is([data-level='3'],[data-level='4'],[data-level='5'],[data-level='6'])]:text-sm";

// A cell wraps between words only, so a wide table scrolls in the box of the view instead of breaking its words letter by letter.
const TABLES = '[&_:is(th,td,th_a,td_a)]:wrap-break-word';

// A task is ticked anywhere on its line of text. Under a coarse pointer that line is a target of 44px (DESIGN.md).
const TASKS = '[&_label:has(>input:enabled)]:cursor-pointer pointer-coarse:[&_li>label]:min-h-11 pointer-coarse:[&_li>label]:py-3';

/** The remote embeds a person loaded, by address. */
const Gate = createContext<{ loaded: ReadonlySet<string>; onLoad: (key: string) => void }>({ loaded: new Set(), onLoad: () => {} });

type RemoteMediumProps = { media: Parameters<MarkdownMediaRenderer>[0]; block: boolean; host: string };

/** A remote embed: a button naming its host until a person loads it, then the medium. */
function RemoteMedium({ media, block, host }: RemoteMediumProps) {
  const { loaded, onLoad } = use(Gate);
  if (loaded.has(media.src)) {
    // Inside a link the medium is a plain image: the link is the click.
    return media.linked ? (
      <img src={media.src} alt={media.alt} loading="lazy" referrerPolicy="no-referrer" className={markdownClasses.image} />
    ) : (
      <MarkdownFigure media={media} block={block} />
    );
  }
  const text = `Load ${WORD[media.kind]} from ${host}`;
  // A link holds no button (nested controls): the link itself loads the embed on its first activation (`click` below).
  if (media.linked) return <span data-remote-medium={media.src}>{text}</span>;
  const button = (
    <Button appearance="outline" size="small" onClick={() => onLoad(media.src)}>
      {text}
    </Button>
  );
  return block ? <p className="my-2">{button}</p> : button;
}

// One function for every view and every render: the view draws again only for a new one.
const renderMedia: MarkdownMediaRenderer = (media, block) => {
  const host = media.embed ? remoteHost(media.src, window.location.origin) : null;
  return host === null ? undefined : <RemoteMedium media={media} block={block} host={host} />;
};

/** The same gate for the editor, which draws each medium in a React root of its own: what was loaded comes with the drawing. */
export const remoteRenderer =
  (loaded: ReadonlySet<string>, onLoad: (key: string) => void): MarkdownMediaRenderer =>
  (media, block) => {
    const drawn = renderMedia(media, block);
    return drawn === undefined ? undefined : <Gate value={{ loaded, onLoad }}>{drawn}</Gate>;
  };

/** What makes item IDs of the text links: the rows of the store, the open item and the navigation of the host. */
export interface ItemLinks {
  rows: ReadonlyMap<string, Pick<Row, 'title'>>;
  selfId: string;
  nav: Pick<ItemNav, 'href' | 'open'>;
}

/**
 * The Markdown of an item. An image, video or PDF embed from another origin does not load with the item: a button with its host stands
 * there, and one click loads that one embed (`loaded` holds the addresses; `onLoad` adds one). The ID of another item of the store is a
 * link to it, titled with its title; a plain click opens it in the host, any other click is the browser's.
 */
type GatedMarkdownProps = {
  /** The Markdown. */
  source: string;
  /** The addresses of the embeds a person loaded. */
  loaded: ReadonlySet<string>;
  /** Loads one embed: adds its address to `loaded`. */
  onLoad: (key: string) => void;
  /** Turns item IDs of the text into links; without it they stay text. */
  itemLinks?: ItemLinks;
  /** The level of the heading above the text: its own headings follow one level below (`headingsUnder` of the view). Default 3, under the "Description" section of the drawer. */
  headingsUnder?: 2 | 3;
  /** A reading width (80ch), centred: the whole description in a wide dialog. */
  readingWidth?: boolean;
  /** A click on a task box; `from` is the offset in `source` of the box's marker (`[`). Without it the boxes are off. */
  onTaskToggle?: (from: number) => void;
};

export function GatedMarkdown({ source, loaded, onLoad, itemLinks, headingsUnder = 3, readingWidth = false, onTaskToggle }: GatedMarkdownProps) {
  const tokens = useMemo(() => (source.length > BODY_MAX ? [] : refTokens(source)), [source]);
  // The view below is drawn again only when something it shows changes: a click reads the handler of this render.
  const toggle = useRef(onTaskToggle);
  toggle.current = onTaskToggle;
  const toggles = onTaskToggle !== undefined;
  // What the links of this text depend on: the linked IDs with their titles, and the address form of the host (it carries the view state).
  // A live event that changes none of them leaves the view as it is.
  let known = '';
  if (itemLinks) {
    for (const id of tokens) {
      const row = id === itemLinks.selfId ? undefined : itemLinks.rows.get(id);
      if (row) known += `${id}\n${row.title}\n`;
    }
  }
  const at = known && itemLinks!.nav.href(itemLinks!.selfId);
  const { view, linked } = useMemo(() => {
    // The addresses the view drew, to tell an item link from any other link on a click.
    const linked = new Map<string, string>();
    let autoLink: MarkdownAutoLink | undefined;
    if (known) {
      const link = refLink(itemLinks!.rows, itemLinks!.nav, itemLinks!.selfId);
      autoLink = {
        pattern: refPattern,
        link: (token) => {
          const found = link(token);
          if (found) linked.set(found.href, token);
          return found;
        }
      };
    }
    const view = (
      <MarkdownView
        value={source}
        headingsUnder={headingsUnder}
        labels={LABELS}
        maxLength={BODY_MAX}
        renderMedia={renderMedia}
        autoLink={autoLink}
        onTaskToggle={toggles ? (task) => toggle.current?.(task.from) : undefined}
        className={`${HEADINGS} ${TABLES} ${TASKS}${readingWidth ? ' mx-auto max-w-[80ch]' : ''}`}
      />
    );
    return { view, linked };
  }, [source, headingsUnder, readingWidth, known, at, toggles]); // eslint-disable-line react-hooks/exhaustive-deps -- `known` and `at` are what `itemLinks` draws
  const gate = useMemo(() => ({ loaded, onLoad }), [loaded, onLoad]);
  // In the capture phase, before a link of the view reacts itself (a link to a medium opens its preview).
  const click = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // the browser's
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    const pending = anchor.querySelector('[data-remote-medium]');
    const id = linked.get(anchor.getAttribute('href')!);
    if (!pending && id === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (pending) onLoad(pending.getAttribute('data-remote-medium')!);
    else itemLinks!.nav.open(id!);
  };
  return (
    <Gate value={gate}>
      <div onClickCapture={click}>{view}</div>
    </Gate>
  );
}
