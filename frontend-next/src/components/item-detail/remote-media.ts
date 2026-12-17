import { definitions, linkOf, obsidianParser } from '@/components/markdown/markdown-format';
import { isAllowedSrc, mediaKind, type MediaKind } from '@/components/media/media-kind';

/** The address of a placeholder link; the number is the index into the list `remoteMedia` returned. */
export const REMOTE_PREFIX = '#remote-media-';

/** An image, video or PDF embed whose address lies on another origin than the app: it loads only when the reader asks. */
export interface RemoteMedium {
  /** The address plus the count of earlier embeds of that address: stable while the text around it changes. */
  key: string;
  host: string;
  kind: MediaKind;
  /** The range of the embed in the source; a link around an image takes the image's place as a whole. */
  from: number;
  to: number;
}

const WORD: Record<MediaKind, string> = { image: 'image', video: 'video', pdf: 'PDF' };

function remoteHost(href: string, origin: string): string | null {
  if (!isAllowedSrc(href)) return null; // the media view shows such an address as text and loads nothing
  try {
    const url = new URL(href, origin);
    return /^https?:$/.test(url.protocol) && url.origin !== origin ? url.host : null;
  } catch {
    return null;
  }
}

/** The embeds of `source` that point to another origin, in source order. */
export function remoteMedia(source: string, origin: string): RemoteMedium[] {
  const tree = obsidianParser('document').parse(source);
  const defs = definitions(tree, source);
  const seen = new Map<string, number>();
  const found: RemoteMedium[] = [];
  tree.iterate({
    enter(ref) {
      if (ref.name !== 'Image') return;
      const target = linkOf(ref.node, source, () => defs);
      const host = target && remoteHost(target.href, origin);
      if (!target || !host) return;
      let outer = ref.node;
      for (let up = outer.parent; up; up = up.parent) if (up.name === 'Link') outer = up;
      const last = found.at(-1);
      if (last && outer.from < last.to) return; // inside a range that is taken already
      const count = seen.get(target.href) ?? 0;
      seen.set(target.href, count + 1);
      found.push({ key: `${target.href}#${count}`, host, kind: mediaKind(target.href) ?? 'image', from: outer.from, to: outer.to });
    }
  });
  return found;
}

/** `source` with every embed that is not in `loaded` replaced by a link to its placeholder (`REMOTE_PREFIX` plus its index). */
export function gateRemote(source: string, media: readonly RemoteMedium[], loaded: ReadonlySet<string>): string {
  let out = '';
  let at = 0;
  media.forEach((medium, index) => {
    if (loaded.has(medium.key)) return;
    const host = medium.host.replace(/[[\]\\]/g, '\\$&');
    out += `${source.slice(at, medium.from)}[Load ${WORD[medium.kind]} from ${host}](${REMOTE_PREFIX}${index})`;
    at = medium.to;
  });
  return out + source.slice(at);
}
