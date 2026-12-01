import type { Student } from "@/lib/api/domain"

export const STUDENT_STATUS_LABELS: Record<Student["status"], string> = {
  STUDYING: "Studying",
  GRADUATED: "Graduated",
  DROPPED_OUT: "Dropped Out",
  TRANSFERRED: "Transferred",
}
