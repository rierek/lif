import { isAllowedSrc } from '@/components/media/media-kind';

/** The host of an address that lies on another origin than the app, else `null`: such a medium loads only when the reader asks. */
export function remoteHost(href: string, origin: string): string | null {
  if (!isAllowedSrc(href)) return null; // the media view shows such an address as text and loads nothing
  try {
    const url = new URL(href, origin);
    return /^https?:$/.test(url.protocol) && url.origin !== origin ? url.host : null;
  } catch {
    return null;
  }
}
