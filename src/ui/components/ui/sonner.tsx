// shadcn's sonner wrapper, without next-themes: PhishFlow is dark only (v1 ships no light theme), so the Toaster
// takes theme="dark" from its caller. Toasts are overlays: overlay carbon, panel radius, the overlay shadow.
import type { CSSProperties } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ theme = "dark", ...props }: ToasterProps) => {
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--pf-border-strong)",
          "--border-radius": "var(--pf-radius-panel)",
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !shadow-[var(--pf-shadow-overlay)] !font-sans",
          title: "!text-sm !font-semibold",
          description: "!text-xs !text-[var(--pf-text-secondary)]",
          actionButton: "!bg-[var(--pf-accent)] !text-[var(--pf-text-on-accent)] !rounded-[var(--pf-radius-control)]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
