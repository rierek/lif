/**
 * The keyboard shortcuts of an application in one table. Pure: no React, no side effect on import, no dependency.
 * The host adds the listener: `window.addEventListener("keydown", register.handle)`.
 */

export type Shortcut = {
  /** Names the entry in error messages. */
  id: string
  /**
   * One or more bindings. Grammar: `[Mod+][Alt+][Shift+]key`, where `key` is a `KeyboardEvent.key` value (`k`, `:`, `Enter`,
   * `ArrowUp`). `Mod` is Cmd on a Mac and Ctrl elsewhere. A binding with `Mod` also works from text fields; any other does not.
   */
  keys: string | readonly string[]
  /** Where the binding holds; the same key may be claimed once per scope. Default: `app`. */
  scope?: string
  run: (event: KeyboardEvent) => void
}

export type ShortcutRegister = {
  /**
   * Runs the entry that claims the key of `event` in the first of `scopes` that has one, prevents the default of the browser and
   * returns true. An event that is already handled (`defaultPrevented`) or belongs to an input method is left alone.
   */
  handle: (event: KeyboardEvent, scopes?: readonly string[]) => boolean
}

const MODIFIERS = ["Mod", "Alt", "Shift"] as const

/** One spelling per binding, so two ways to write it collide. A printable key alone carries Shift in its value (`:`, `?`, `M`). */
function canonical(binding: string): string {
  // The key itself may be "+", as in "Mod++".
  const [, prefix = "", key = ""] = /^((?:(?:Mod|Alt|Shift)\+)*)(.+)$/.exec(binding) ?? []
  const held = prefix.split("+")
  const chord = held.includes("Mod") || held.includes("Alt")
  const shift = held.includes("Shift") && (chord || key.length > 1)
  return [...MODIFIERS.filter((name) => (name === "Shift" ? shift : held.includes(name))), chord ? key.toLowerCase() : key].join("+")
}

/** Keys a page must leave to the browser: tabs and windows, address bar, reload, find, print, save, editing, zoom, history, focus. */
export const RESERVED_KEYS: readonly string[] = [
  ..."acdfghjlmnopqrstuvwxyz0123456789+-=[]".split("").map((key) => `Mod+${key}`),
  ...["n", "t", "w", "r", "i", "j", "c", "p", "z"].map((key) => `Mod+Shift+${key}`),
  "Mod+Tab",
  "Mod+Shift+Tab",
  "Alt+arrowleft",
  "Alt+arrowright",
  "Tab",
  "Shift+Tab",
  "F1",
  "F5",
  "F11",
  "F12",
]

const reserved = new Set(RESERVED_KEYS.map(canonical))

/** Fields where a typed character or Enter belongs to the field. */
function inTextField(event: KeyboardEvent): boolean {
  const target = (event.composedPath?.()[0] ?? event.target) as (Partial<HTMLInputElement> & { isContentEditable?: boolean }) | null
  if (!target) return false
  if (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true
  return target.tagName === "INPUT" && !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file", "image"].includes(target.type ?? "text")
}

/** The letter of a key event. On a layout without Latin letters (Cyrillic, Greek) the position of the key names it. */
export function letterOf({ key, code, shiftKey }: Pick<KeyboardEvent, "key" | "code" | "shiftKey">): string {
  if (!/^\p{L}$/u.test(key) || /\p{Script=Latin}/u.test(key) || !/^Key[A-Z]$/.test(code ?? "")) return key
  return shiftKey ? code.slice(3) : code.slice(3).toLowerCase()
}

const onMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * Throws if two bindings claim the same key in one scope, or if a binding is a reserved browser key.
 * `mac` overrides the platform detection, for tests.
 */
export function createShortcutRegister(entries: readonly Shortcut[], { mac }: { mac?: boolean } = {}): ShortcutRegister {
  const scopes = new Map<string, Map<string, Shortcut>>()
  for (const entry of entries) {
    const scope = entry.scope ?? "app"
    const table = scopes.get(scope) ?? new Map<string, Shortcut>()
    scopes.set(scope, table)
    for (const binding of [entry.keys].flat()) {
      // Such a binding would never match: `Mod` is the only name for Cmd and Ctrl.
      if (/(^|\+)(ctrl|control|cmd|command|meta)\+/i.test(binding)) throw new Error(`Shortcut "${binding}" of "${entry.id}" names a platform key; write "Mod".`)
      const key = canonical(binding)
      if (reserved.has(key)) throw new Error(`Shortcut "${binding}" of "${entry.id}" is reserved by the browser.`)
      const taken = table.get(key)
      if (taken) throw new Error(`Shortcut "${binding}" is claimed twice in scope "${scope}": by "${taken.id}" and "${entry.id}".`)
      table.set(key, entry)
    }
  }

  return {
    handle(event, active = ["app"]) {
      // 229: the keydown that an input method sends while it composes.
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return false
      const isMac = mac ?? onMac()
      const mod = isMac ? event.metaKey : event.ctrlKey
      // Ctrl on a Mac and the Windows key elsewhere belong to the system and to text fields.
      if (isMac ? event.ctrlKey : event.metaKey) return false
      if (!mod && inTextField(event)) return false
      const key = canonical(`${mod ? "Mod+" : ""}${event.altKey ? "Alt+" : ""}${event.shiftKey ? "Shift+" : ""}${letterOf(event)}`)
      for (const scope of active) {
        const entry = scopes.get(scope)?.get(key)
        if (!entry) continue
        event.preventDefault()
        // A held key is taken from the browser but runs once.
        if (!event.repeat) entry.run(event)
        return true
      }
      return false
    },
  }
}
