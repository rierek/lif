type MediaKind = "image" | "video" | "pdf"

// A Map: the extension comes from the address, and an object would answer `constructor` and `__proto__` with a function and Object.prototype.
const KIND_BY_EXTENSION = new Map<string, MediaKind>([
  ["png", "image"],
  ["jpg", "image"],
  ["jpeg", "image"],
  ["gif", "image"],
  ["webp", "image"],
  ["avif", "image"],
  ["svg", "image"],
  ["mp4", "video"],
  ["webm", "video"],
  ["mov", "video"],
  ["pdf", "pdf"],
])

// scheme://host at the start; the host may carry a dot that is no file extension.
const ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i

/** The kind of a medium by the extension of its URL, or `null` when the extension is unknown. Case, query and fragment do not matter. */
function mediaKind(url: string): MediaKind | null {
  const path = url.replace(ORIGIN, "").split(/[?#]/, 1)[0]
  const file = path.slice(path.lastIndexOf("/") + 1)
  const dot = file.lastIndexOf(".")
  if (dot < 0) return null
  return KIND_BY_EXTENSION.get(file.slice(dot + 1).toLowerCase()) ?? null
}

// A source holds no white space, no backslash and no control character: a browser reads `\` as `/` and drops a tab or a line break from a URL,
// so each of them can hide a second slash or a scheme.
const UNSAFE = /[\s\\\x00-\x1f\x7f]/
const WEB = /^https?:\/\/[^\s\\\x00-\x1f\x7f]+$/i

// A path of the app starts with one slash and holds no `//` anywhere, because `/.//host` and `/a/..//host` resolve to `//host`.
const isAppPath = (src: string) => src.startsWith("/") && !UNSAFE.test(src) && !src.includes("//")

/**
 * True for a source a medium may load: a web address (`http` or `https`) or a path of the app. Everything else, `data:` included, is refused.
 * It decides on a decoded URL: pass an address from Markdown through the decoding of entities and escapes first.
 */
function isAllowedSrc(src: string): boolean {
  return isAppPath(src) || WEB.test(src)
}

export { isAllowedSrc, mediaKind }
export type { MediaKind }

