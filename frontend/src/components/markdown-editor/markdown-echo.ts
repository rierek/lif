export type Report = {
  length: number
  hash: number
  /** Set when the host caught up with the document while this report was still to come: the time (`performance.now()`) it stops counting. */
  until?: number
}

/**
 * The most reports kept. The queue loses the reports up to each echo and is emptied when the host sets a text that is the document and
 * none of the reports, so it stays short; this bound is for a host that never passes anything back. At about 40 bytes a report it is
 * about 160 KB at most. When it is passed the oldest report goes, and a late echo of it would then count as a change from outside.
 */
export const MAX_REPORTS = 4096

/**
 * How long, in milliseconds, the reports that were still to come when the host caught up with the document keep counting as echoes.
 * A host that is slow but passes every report back (a correction: `te`, `teh`, Backspace, `te`, and the echoes arrive in order, the first
 * `te` while the document is `te`) has its later echoes ahead of it, and they must not replace the document. A host that batches passes
 * back only some of them, and a later reset to an earlier text (Discard) must not be taken for an echo that never came. The two cannot
 * be told apart by the texts, so time decides: 3 s is three times the old window of one second, longer than a debounced save or a server
 * check takes, and short enough that a reset a person makes after it is a reset.
 */
export const KEPT_ECHO_WINDOW = 3000

// cyrb53: a fast 53-bit string hash, not a cryptographic one. A collision needs the same length as well, and costs one wrong "echo" of a
// text that the host set from outside.
function fingerprint(text: string): number {
  let one = 0xdeadbeef
  let two = 0x41c6ce57
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    one = Math.imul(one ^ code, 2654435761)
    two = Math.imul(two ^ code, 1597334677)
  }
  one = Math.imul(one ^ (one >>> 16), 2246822507) ^ Math.imul(two ^ (two >>> 13), 3266489909)
  two = Math.imul(two ^ (two >>> 16), 2246822507) ^ Math.imul(one ^ (one >>> 13), 3266489909)
  return 4294967296 * (2097151 & two) + (one >>> 0)
}

/** Adds a report of `text`. */
export function remember(reports: Report[], text: string): void {
  reports.push({ length: text.length, hash: fingerprint(text) })
  if (reports.length > MAX_REPORTS) reports.splice(0, reports.length - MAX_REPORTS)
}

/** The place of the first report that says `text`, or -1. The hash is made only when a report has the length. */
export function echoOf(reports: readonly Report[], text: string): number {
  let hash: number | undefined
  return reports.findIndex((report) => report.length === text.length && report.hash === (hash ??= fingerprint(text)))
}

/**
 * Weighs a value of the host against the queue: whether it is the echo of a report (the document stays), and the queue after it.
 * `same`: the value is the document. Then the host has caught up. The reports up to and including the echo are done; the later ones are
 * still to come, so they stay, but only for `KEPT_ECHO_WINDOW`. A value that is the document and no report empties the queue. A value
 * that is no report and no document is a change from outside: the caller replaces the document and empties the queue.
 */
export function takeEcho(reports: readonly Report[], text: string, same: boolean, now: number): { echo: boolean; reports: Report[] } {
  const live = reports.filter((report) => report.until === undefined || report.until > now)
  const at = echoOf(live, text)
  if (at < 0) return { echo: false, reports: same ? [] : live }
  const rest = live.slice(at + 1)
  return { echo: true, reports: same ? rest.map((report) => ({ ...report, until: report.until ?? now + KEPT_ECHO_WINDOW })) : rest }
}
