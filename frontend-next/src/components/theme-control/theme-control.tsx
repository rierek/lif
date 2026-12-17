import { useId } from "react"

import { cn } from "@/lib/utils"

import { DEFAULT_THEME_KEY, THEME_CHOICES, useThemeChoice, writeThemeChoice } from "./theme-store"
import type { ThemeChoice } from "./theme-store"

type ThemeControlProps = Omit<React.ComponentProps<"div">, "children" | "role" | "aria-label"> & {
  /** The accessible name of the group, for example "Darstellung". A text of the host, in its language. Default: `Theme`. */
  label?: string
  /** The visible text of each choice, in the language of the host. A missing choice keeps its English text. */
  labels?: Partial<Record<ThemeChoice, string>>
  /** The key under which the choice is kept in `localStorage`. Default: `fek.theme`. Give the same key to `useApplyTheme`. */
  storageKey?: string
}

const DEFAULT_LABELS: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", system: "System" }

/** Sun, moon and monitor (Lucide shapes): a picture beside each word, so the choice does not hang on the word alone. */
const ICONS: Record<ThemeChoice, React.ReactNode> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </>
  ),
  dark: <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />,
  system: (
    <>
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
}

/**
 * Three choices, light, dark and system, as one radio group of native radio buttons. The picker only writes the choice
 * to `localStorage`; `useApplyTheme` (or `startTheme`) applies it to the root element. Several pickers and tabs stay in
 * step. Arrow keys move between the choices, Tab enters and leaves the group. The chosen option has a neutral tint and bold text.
 */
function ThemeControl({ label = "Theme", labels, storageKey = DEFAULT_THEME_KEY, className, ...group }: ThemeControlProps) {
  const name = useId()
  const choice = useThemeChoice(storageKey)

  return (
    <div
      {...group}
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-md border border-border-strong bg-canvas p-0.5 text-sm text-text", className)}
    >
      {THEME_CHOICES.map((value) => (
        <label
          key={value}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 rounded px-1 py-1",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring",
            "has-checked:bg-inset has-checked:font-semibold",
          )}
        >
          <input type="radio" name={name} value={value} checked={choice === value} onChange={() => writeThemeChoice(value, storageKey)} className="sr-only" />
          <svg aria-hidden viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {ICONS[value]}
          </svg>
          {labels?.[value] ?? DEFAULT_LABELS[value]}
        </label>
      ))}
    </div>
  )
}

export { ThemeControl }
export type { ThemeControlProps }
