import { useLocation, useNavigate } from "react-router-dom"
import { CalendarDays } from "lucide-react"

import { Button } from "@/components/ui/button"
import { FOOTER_NAV_ITEMS } from "@/lib/constants/nav-items"
import { useAppSelector } from "@/lib/redux/hooks"
import { useIsSuperUser, usePermissions } from "@/hooks/use-has-permissions"
import { cn } from "@/lib/utils"
import {
  STUDENT_PORTAL_SECTIONS,
  studentPortalHref,
  studentPortalSection,
} from "@/lib/constants/student-portal"

export function AppFooter() {
  const navigate = useNavigate()
  const location = useLocation()
  const roles = useAppSelector((state) => state.auth.profile?.roles ?? [])
  const permissions = usePermissions()
  const isSuperuser = useIsSuperUser()
  const isStudent = roles.some((role) => role.codename === "STUDENT")
  const items = FOOTER_NAV_ITEMS.filter(
    (item) =>
      item.showInSidebar !== false &&
      (!item.permission ||
        permissions.includes(item.permission) ||
        isSuperuser) &&
      (!item.role || roles.some((role) => role.codename === item.role)) &&
      (!item.allowedRoles ||
        isSuperuser ||
        roles.some((role) => item.allowedRoles?.includes(role.codename))) &&
      (!item.deniedRoles ||
        !roles.some((role) => item.deniedRoles?.includes(role.codename))) &&
      (!item.superuserOnly || isSuperuser)
  )

  const studentItems = [
    ...STUDENT_PORTAL_SECTIONS.map((section) => ({
      label: section.label,
      shortLabel: section.shortLabel,
      href: studentPortalHref(section.value),
      icon: section.icon,
      active:
        location.pathname === "/student" &&
        studentPortalSection(
          new URLSearchParams(location.search).get("section")
        ) === section.value,
    })),
    {
      label: "Academic Calendar",
      shortLabel: "Calendar",
      href: "/academics/calendar",
      icon: CalendarDays,
      active: location.pathname === "/academics/calendar",
    },
  ]

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
      <nav aria-label="Primary mobile navigation">
        <div className="flex w-full items-center justify-around">
          {(isStudent ? studentItems : items).map((item) => {
            const Icon = item.icon
            const isActive =
              "active" in item
                ? item.active
                : location.pathname === item.href ||
                  location.pathname.startsWith(`${item.href}/`)
            const visibleLabel =
              "shortLabel" in item
                ? item.shortLabel
                : item.href === "/attention"
                  ? "Attention"
                  : item.href === "/student"
                    ? "My Progress"
                    : item.label

            return (
              <Button
                key={item.label}
                variant="ghost"
                size="sm"
                onClick={() => {
                  navigate(item.href)
                  if (isStudent)
                    window.scrollTo({ top: 0, behavior: "instant" })
                }}
                aria-current={isActive ? "page" : undefined}
                aria-label={
                  visibleLabel === item.label
                    ? item.label
                    : `${visibleLabel} — ${item.label}`
                }
                className={cn(
                  "h-11 min-w-12 flex-col gap-0.5 rounded-md px-2 text-[10px] transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="max-w-16 truncate">{visibleLabel}</span>
              </Button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
