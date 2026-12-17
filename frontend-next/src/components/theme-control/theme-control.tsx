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

/**
 * Three choices, light, dark and system, as one radio group of native radio buttons. The picker only writes the choice
 * to `localStorage`; `useApplyTheme` (or `startTheme`) applies it to the root element. Several pickers and tabs stay in
 * step. Arrow keys move between the choices, Tab enters and leaves the group.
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
            "cursor-pointer rounded px-3 py-1",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring",
            "has-checked:bg-brand has-checked:text-brand-text",
          )}
        >
          <input type="radio" name={name} value={value} checked={choice === value} onChange={() => writeThemeChoice(value, storageKey)} className="sr-only" />
          {labels?.[value] ?? DEFAULT_LABELS[value]}
        </label>
      ))}
    </div>
  )
}

export { ThemeControl }
export type { ThemeControlProps }
