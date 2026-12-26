import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const surfaceVariants = cva("text-text", {
  variants: {
    level: {
      canvas: "bg-canvas",
      shell: "bg-shell",
      group: "bg-group",
      tile: "bg-tile",
      inset: "bg-inset",
    },
  },
  defaultVariants: { level: "canvas" },
})

type SurfaceProps = useRender.ComponentProps<"div"> & VariantProps<typeof surfaceVariants>

/** A filled area on one step of the surface ladder. Nest steps in order: canvas, shell, group, tile, inset. */
function Surface({ level, className, render, ...props }: SurfaceProps) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">({ className: cn(surfaceVariants({ level }), className) }, props),
  })
}

export { Surface, surfaceVariants }
export type { SurfaceProps }
