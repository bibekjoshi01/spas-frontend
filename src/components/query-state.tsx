import type { ReactElement, ReactNode } from "react"
import { AlertCircle, Inbox, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { TableSkeleton } from "@/components/skeletons"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { LoadingRegion, LoadingSpinner } from "@/components/loading-state"

interface QueryStateProps {
  isLoading: boolean
  /**
   * A refetch running over data that is already on screen.
   *
   * Content remains readable while native actions pause and a small progress
   * indicator identifies the refresh. Filters outside the region stay usable.
   */
  isFetching?: boolean
  /** Keep the last loaded data available for reading after a temporary outage. */
  hasData?: boolean
  loadingLabel?: string
  refreshLabel?: string
  error?: unknown
  isEmpty?: boolean
  onRetry?: () => void
  /**
   * What to draw while loading: one of the stock shapes, or a skeleton built
   * for this screen in particular. A report whose layout nothing stock
   * resembles should pass its own — see `@/components/skeletons`.
   */
  skeleton?: SkeletonVariant | ReactElement
  emptyTitle?: string
  emptyMessage?: string
  emptyAction?: ReactNode
  children: ReactNode
}

/**
 * One place that decides what a screen shows before its data arrives.
 *
 * Every list screen routes through this so loading, failure and emptiness look
 * the same everywhere and no screen forgets one of the three.
 */
export function QueryState({
  isLoading,
  isFetching,
  hasData = false,
  loadingLabel = "Loading Data",
  refreshLabel = "Updating Data",
  error,
  isEmpty,
  onRetry,
  skeleton = "cards",
  emptyTitle = "Nothing Here Yet",
  emptyMessage = "Once there is something to show, it will appear here.",
  emptyAction,
  children,
}: QueryStateProps) {
  if (isLoading) {
    return (
      <LoadingRegion label={loadingLabel}>
        {typeof skeleton === "string" ? (
          <LoadingSkeleton variant={skeleton} />
        ) : (
          skeleton
        )}
      </LoadingRegion>
    )
  }

  const status =
    error && typeof error === "object" && "status" in error
      ? error.status
      : undefined
  const keepData = Boolean(
    error &&
    hasData &&
    (status === undefined ||
      (typeof status === "number" &&
        (status >= 500 || status === 408 || status === 429)))
  )

  if (error && !keepData) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center"
        role="alert"
      >
        <AlertCircle className="size-8 text-destructive" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">Could Not Load Data</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {apiErrorMessage(error)}
          </p>
        </div>
        {onRetry && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="size-4" aria-hidden />
            Try Again
          </Button>
        )}
      </div>
    )
  }

  const content = isEmpty ? (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center">
      <Inbox className="size-8 text-muted-foreground" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium">{emptyTitle}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{emptyMessage}</p>
      </div>
      {emptyAction}
    </div>
  ) : (
    children
  )

  if (isFetching === undefined && !keepData) return <>{content}</>

  return (
    <div className="relative" aria-busy={isFetching || undefined}>
      {keepData && (
        <div
          className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
          role="alert"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Could Not Refresh Data</p>
            <p className="mt-0.5 text-xs">
              The last loaded data is shown. It may not reflect your latest
              filters.
            </p>
          </div>
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={onRetry}
            >
              Try Again
            </Button>
          )}
        </div>
      )}
      <div className="relative min-w-0">
        <fieldset
          className="m-0 min-w-0 border-0 p-0"
          disabled={Boolean(isFetching || keepData)}
        >
          {content}
        </fieldset>
        {isFetching && <BusyOverlay label={refreshLabel} />}
      </div>
    </div>
  )
}

/**
 * An indeterminate refresh indicator. Short requests avoid a visual flash;
 * content is never blurred, and keyboard scrolling stays available.
 */
export function BusyOverlay({ label = "Updating Data" }: { label?: string }) {
  return (
    <div
      className="loading-refresh-status pointer-events-none absolute inset-x-0 top-0 z-10"
      role="status"
      aria-live="polite"
    >
      <div className="loading-track h-0.5" aria-hidden>
        <span />
      </div>
      <span className="absolute top-2 right-2 flex items-center gap-2 rounded-full border bg-card px-2.5 py-1 text-xs font-medium shadow-sm">
        <InlineSpinner />
        {label}
      </span>
    </div>
  )
}

type SkeletonVariant = "cards" | "table" | "stats"

function LoadingSkeleton({ variant }: { variant: SkeletonVariant }) {
  if (variant === "stats") {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-3 rounded-lg border bg-card p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
    )
  }

  if (variant === "table") return <TableSkeleton />

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-lg border bg-card p-4">
          <Skeleton className="size-8" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
          <div className="border-t pt-3">
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** A dense inline spinner for buttons and toolbars. */
export function InlineSpinner({ className }: { className?: string }) {
  return <LoadingSpinner className={cn(className)} />
}
