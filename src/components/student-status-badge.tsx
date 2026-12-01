import { Badge } from "@/components/ui/badge"
import type { Student } from "@/lib/api/domain"
import { STUDENT_STATUS_LABELS } from "@/lib/student-status"
import { formatStatusLabel } from "@/lib/utils"

const statusStyles: Record<Student["status"], string> = {
  STUDYING:
    "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200",
  GRADUATED:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  DROPPED_OUT:
    "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
  TRANSFERRED:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
}

export function StudentStatusBadge({ status }: { status: string }) {
  const key = status as Student["status"]
  return (
    <Badge
      variant="outline"
      className={statusStyles[key]}
      data-student-status={status}
    >
      {STUDENT_STATUS_LABELS[key] ?? formatStatusLabel(status)}
    </Badge>
  )
}
