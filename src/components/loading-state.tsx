import { useEffect, useState, type ReactNode } from "react"
import { AlertCircle, LoaderCircle, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function LoadingSpinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      className={cn("size-4 shrink-0 motion-safe:animate-spin", className)}
      aria-hidden
    />
  )
}

function SlowLoadingHint() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000)
    return () => window.clearTimeout(timer)
  }, [])
  return slow ? (
    <p
      className="mt-3 text-xs leading-relaxed text-muted-foreground"
      role="status"
    >
      This is taking longer than usual. Please check your connection if it
      continues.
    </p>
  ) : null
}

/** One announcement per loading region; placeholder shapes stay decorative. */
export function LoadingRegion({
  label = "Loading Data",
  children,
  className,
}: {
  label?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn("min-w-0 space-y-3", className)}
      data-slot="loading-region"
      aria-busy="true"
    >
      <div
        className="flex items-center gap-2 text-xs font-medium text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        <LoadingSpinner className="size-3.5 text-primary" />
        {label}
      </div>
      <div aria-hidden="true">{children}</div>
      <SlowLoadingHint />
    </div>
  )
}

/** A continuous first-paint, hydration, and session-validation experience. */
export function WorkspaceLoader({
  title = "Opening Your Workspace",
  description = "Preparing your college workspace.",
  onRetry,
}: {
  title?: string
  description?: string
  onRetry?: () => void
}) {
  return (
    <main
      className="grid min-h-dvh place-items-center bg-background p-6"
      data-slot="workspace-loader"
      aria-busy={!onRetry}
    >
      <div className="w-full max-w-sm rounded-xl border bg-card px-7 py-8 text-center shadow-sm">
        <img
          src="/spas-mark.svg"
          alt=""
          aria-hidden
          className="mx-auto mb-4 size-12"
          width={48}
          height={48}
        />
        <p className="text-xs font-semibold tracking-wider text-muted-foreground">
          SPAS Workspace
        </p>
        <h1 className="mt-3 text-lg font-semibold tracking-tight">{title}</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
        {onRetry ? (
          <div className="mt-6 space-y-4">
            <AlertCircle
              className="mx-auto size-5 text-destructive"
              aria-hidden
            />
            <Button variant="outline" onClick={onRetry}>
              <RotateCcw className="size-4" aria-hidden />
              Try Again
            </Button>
          </div>
        ) : (
          <>
            <div className="loading-track mt-6" aria-hidden>
              <span />
            </div>
            <p
              className="mt-3 text-xs text-muted-foreground"
              role="status"
              aria-live="polite"
            >
              Connecting securely…
            </p>
            <SlowLoadingHint />
          </>
        )}
      </div>
    </main>
  )
}
