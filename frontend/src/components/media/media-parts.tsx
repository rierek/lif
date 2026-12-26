import { useEffect, useState, type ReactNode, type RefObject } from "react"

import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"

/**
 * True while the element is within `margin` of the viewport. With `keep` it stays true once it was: a loaded medium stays. False on the first render, on the
 * server too, so the markup matches; without `IntersectionObserver` it is true right after.
 * A medium in a long text loads when the reader nears it, so a text with many media requests the few near the screen, not all.
 */
function useNearViewport(ref: RefObject<HTMLElement | null>, margin: string, keep = true): boolean {
  const [near, setNear] = useState(false)
  const settled = keep && near
  useEffect(() => {
    const element = ref.current
    if (settled || !element) return
    if (typeof IntersectionObserver === "undefined") {
      setNear(true)
      return
    }
    // The last entry is the newest state of the element.
    const observer = new IntersectionObserver((entries) => setNear(entries[entries.length - 1]!.isIntersecting), { rootMargin: margin })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, margin, settled])
  return near
}

const ICONS = {
  down: "M3 6l5 5 5-5",
  up: "M3 10l5-5 5 5",
  minus: "M3 8h10",
  plus: "M8 3v10M3 8h10",
  width: "M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3",
  download: "M8 2v8M4.5 7L8 10.5 11.5 7M3 13h10",
  image: "M2.5 3.5h11v9h-11zM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5",
  play: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM6.5 5.5L11 8l-4.5 2.5z",
  file: "M4 1.5h5.5L13 5v9.5H4zM9.5 1.5V5H13",
} as const

type IconName = keyof typeof ICONS

function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={ICONS[name]} />
    </svg>
  )
}

function IconButton({ icon, label, disabled, onClick }: { icon: IconName; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn("inline-flex size-8 items-center justify-center rounded-md text-text hover:bg-tile disabled:opacity-40 disabled:hover:bg-transparent", FOCUS)}
    >
      <Icon name={icon} />
    </button>
  )
}

// An address with a scheme names a host. Without a location (server rendering) every such address counts as another origin.
// An address that no URL parser reads, a bracket as the host for one, passes the allow-list (it asks for no host) and counts as another origin too: the render must never throw.
function isCrossOrigin(href: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) return false
  if (typeof location === "undefined") return true
  try {
    return new URL(href, location.href).origin !== location.origin
  } catch {
    return true
  }
}

/**
 * The link that saves the file. `href` must already have passed `isAllowedSrc`.
 * A browser ignores `download` for another origin and would open the file in the current tab, so that page, an editor perhaps, would be gone: such a link opens a new tab instead.
 */
function DownloadLink({ href, name, children, className }: { href: string; name?: string; children: ReactNode; className?: string }) {
  const away = isCrossOrigin(href)
  return (
    <a
      href={href}
      {...(away ? { target: "_blank", rel: "noopener noreferrer" } : { download: name || true })}
      className={cn("inline-flex items-center gap-1.5 rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-tile", FOCUS, className)}
    >
      <Icon name="download" />
      {children}
    </a>
  )
}

/** A centred message in a box: the title says what is wrong, the hint what the reader can do. */
function MediaMessage({ icon, title, hint, children }: { icon: IconName; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 rounded-md bg-inset p-6 text-center text-text">
      <Icon name={icon} size={32} />
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-xs text-xs text-text-muted">{hint}</p>}
      {children}
    </div>
  )
}

export { DownloadLink, FOCUS, Icon, IconButton, MediaMessage, useNearViewport }
export type { IconName }

