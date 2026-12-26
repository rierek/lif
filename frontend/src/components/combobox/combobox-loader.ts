export type LoadItems<T> = (query: string, signal: AbortSignal) => Promise<readonly T[]>

/** The outcome of the latest request: the answer or the error text, and the query it belongs to. */
export type Loaded<T> = { query: string; answer: readonly T[]; error: string | null }

/**
 * Debounced, abortable loading. Each `request` waits `delay` ms without a newer request, aborts the call that runs, and reports the
 * outcome of the latest request only: an answer or error of an aborted call is dropped, also when the caller ignores the signal.
 */
export function createLoader<T>(load: () => LoadItems<T>, delay: number, report: (loaded: Loaded<T>) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let current: AbortController | undefined
  const cancel = () => {
    clearTimeout(timer)
    current?.abort()
    current = undefined
  }
  const request = (query: string) => {
    cancel()
    const control = (current = new AbortController())
    timer = setTimeout(() => {
      load()(query, control.signal).then(
        (answer) => {
          if (!control.signal.aborted) report({ query, answer, error: null })
        },
        (error: unknown) => {
          if (!control.signal.aborted) report({ query, answer: [], error: error instanceof Error ? error.message : String(error) })
        },
      )
    }, delay)
  }
  return { request, cancel }
}
