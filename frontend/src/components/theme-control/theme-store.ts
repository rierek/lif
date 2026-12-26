import { useCallback, useEffect, useSyncExternalStore } from "react"

type ThemeChoice = "light" | "dark" | "system"

const THEME_CHOICES: readonly ThemeChoice[] = ["light", "dark", "system"]
/** The default key under which the choice is kept in `localStorage`. TGR uses `tgr.darstellung`. */
const DEFAULT_THEME_KEY = "fek.theme"
const SYSTEM_QUERY = "(prefers-color-scheme: dark)"

/** The choice for a stored value: `light`, `dark` or `system`; anything else, including nothing stored, is `system`. */
function parseThemeChoice(value: unknown): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === value) ?? "system"
}

/** Whether the page is dark for a choice: `dark` always, `light` never, `system` as the operating system says. */
function themeIsDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === "system" ? systemDark : choice === "dark"
}

type ThemeOptions = {
  /** The key under which the choice is kept in `localStorage`. Default: `fek.theme`. */
  storageKey?: string
  /** Also set `data-theme="dark"` or `data-theme="light"` on the root element, the switch TGR uses. Default: off. */
  dataTheme?: boolean
}

type ThemeRoot = { classList: Pick<DOMTokenList, "toggle">; setAttribute: HTMLElement["setAttribute"] }

/**
 * Sets or removes the class `dark` on the element. Dark mode is that class, not the system preference, as the theme
 * item says. With `dataTheme` the attribute `data-theme` carries the same answer, `dark` or `light`.
 */
function applyThemeChoice(root: ThemeRoot, choice: ThemeChoice, systemDark: boolean, dataTheme = false): void {
  const dark = themeIsDark(choice, systemDark)
  root.classList.toggle("dark", dark)
  if (dataTheme) root.setAttribute("data-theme", dark ? "dark" : "light")
}

/** The choice per key while the storage cannot be written, so a choice the storage refuses holds for the open page. */
const fallback = new Map<string, ThemeChoice>()
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

/**
 * The choice kept for the open page when the storage refused it, else the stored choice, or `system` when nothing valid
 * is stored or the storage cannot be read (a blocked storage throws on the property read).
 */
function readThemeChoice(key: string = DEFAULT_THEME_KEY): ThemeChoice {
  const kept = fallback.get(key)
  if (kept) return kept
  try {
    return parseThemeChoice(window.localStorage.getItem(key))
  } catch {
    return "system"
  }
}

/** Keeps the choice and applies it to every started theme and picker. A storage that refuses it keeps the choice for the open page only. */
function writeThemeChoice(choice: ThemeChoice, key: string = DEFAULT_THEME_KEY): void {
  try {
    window.localStorage.setItem(key, choice)
    fallback.delete(key)
  } catch {
    fallback.set(key, choice)
  }
  notify()
}

/** Calls `onChange` when the choice changes on this page or, through the `storage` event, in another tab. Returns the stop function. */
function subscribeThemeChoice(key: string, onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== key) return
    onChange()
  }
  listeners.add(onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener("storage", onStorage)
  }
}

/**
 * Applies the stored choice to the root element and keeps it applied: a change of the choice, in this tab or another,
 * and with `system` a change of `prefers-color-scheme`. Returns the stop function. Call it once at the start of the app.
 */
function startTheme({ storageKey = DEFAULT_THEME_KEY, dataTheme = false }: ThemeOptions = {}): () => void {
  const root = document.documentElement
  const query = window.matchMedia(SYSTEM_QUERY)
  const apply = () => {
    const choice = readThemeChoice(storageKey)
    applyThemeChoice(root, choice, query.matches, dataTheme)
    // The browser takes a `theme-color` tag whose media matches: the tag of the scheme on screen matches, the other never.
    const scheme = themeIsDark(choice, query.matches) ? "dark" : "light"
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][data-scheme]')) meta.media = meta.dataset.scheme === scheme ? "all" : "not all"
  }
  apply()
  const stop = subscribeThemeChoice(storageKey, apply)
  query.addEventListener("change", apply)
  return () => {
    stop()
    query.removeEventListener("change", apply)
  }
}

/** Starts the theme for the life of the calling component. Put it once in the app root; the theme then applies without a picker. */
function useApplyTheme({ storageKey, dataTheme }: ThemeOptions = {}): void {
  useEffect(() => startTheme({ storageKey, dataTheme }), [storageKey, dataTheme])
}

/**
 * The inline script for the head of the page, as a string, so the class `dark` (and with `dataTheme` the attribute
 * `data-theme`) is set before the first paint. It does what `startTheme` does for the first apply and uses the same key,
 * choices and query. Put it first in `<head>`; with a strict Content-Security-Policy allow it by hash or nonce.
 */
function themeFirstPaintScript({ storageKey = DEFAULT_THEME_KEY, dataTheme = false }: ThemeOptions = {}): string {
  return (
    `(function(){try{var c="system";try{var v=window.localStorage.getItem(${JSON.stringify(storageKey)});` +
    `if(${JSON.stringify(THEME_CHOICES)}.indexOf(v)>=0)c=v}catch(e){}` +
    `var d=c==="dark"||(c==="system"&&window.matchMedia(${JSON.stringify(SYSTEM_QUERY)}).matches);` +
    `var r=document.documentElement;r.classList.toggle("dark",d);` +
    (dataTheme ? `r.setAttribute("data-theme",d?"dark":"light");` : "") +
    `}catch(e){}})()`
  )
}

/** The current choice for a key, following this tab and the `storage` event. Server render and hydration see `system`. */
function useThemeChoice(key: string = DEFAULT_THEME_KEY): ThemeChoice {
  return useSyncExternalStore(
    useCallback((onChange) => subscribeThemeChoice(key, onChange), [key]),
    () => readThemeChoice(key),
    () => "system",
  )
}

export {
  applyThemeChoice,
  DEFAULT_THEME_KEY,
  parseThemeChoice,
  readThemeChoice,
  startTheme,
  subscribeThemeChoice,
  THEME_CHOICES,
  themeFirstPaintScript,
  themeIsDark,
  useApplyTheme,
  useThemeChoice,
  writeThemeChoice,
}
export type { ThemeChoice, ThemeOptions }
