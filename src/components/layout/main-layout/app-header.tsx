import { matchPath, useLocation } from "react-router-dom"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { privateRoutes } from "@/routes/route-config"
import { useHasRole } from "@/hooks/use-has-permissions"
import { cn } from "@/lib/utils"

interface AppHeaderProps {
  onActionsSlotChange: (element: HTMLDivElement | null) => void
}

export default function AppHeader({ onActionsSlotChange }: AppHeaderProps) {
  const { pathname } = useLocation()
  const isStudent = useHasRole("STUDENT")
  const route = privateRoutes.find((item) => matchPath(item.path, pathname))
  const fallbackTitle = pathname
    .split("/")
    .filter(Boolean)
    .at(-1)
    ?.replace(/-/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase())

  return (
    <header className="sticky top-0 z-20 flex min-h-14 min-w-0 items-center border-b bg-background/95 py-2 backdrop-blur">
      <div
        className={cn(
          "mx-auto flex w-full max-w-[1600px] min-w-0 flex-wrap items-center gap-2 px-3 sm:gap-3 md:flex-nowrap md:px-4",
          isStudent && "flex-nowrap",
          pathname === "/student" && "max-w-6xl md:px-5"
        )}
      >
        <SidebarTrigger />
        <div className="h-5 w-px bg-border" aria-hidden="true" />
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">
          {route?.title ?? fallbackTitle ?? "SPAS"}
        </h1>
        <div
          ref={onActionsSlotChange}
          className={cn(
            "order-3 flex w-full min-w-0 items-center justify-end gap-2 empty:hidden md:order-none md:ml-auto md:w-auto",
            isStudent && "order-none ml-auto w-auto"
          )}
        />
      </div>
    </header>
  )
}
