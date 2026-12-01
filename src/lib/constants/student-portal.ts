import {
  BookOpen,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
} from "lucide-react"

export const STUDENT_PORTAL_SECTIONS = [
  {
    value: "overview",
    label: "Overview",
    shortLabel: "Home",
    icon: LayoutDashboard,
  },
  {
    value: "subjects",
    label: "My Subjects",
    shortLabel: "Subjects",
    icon: BookOpen,
  },
  {
    value: "assignments",
    label: "Assignments",
    shortLabel: "Tasks",
    icon: ClipboardList,
  },
  {
    value: "record",
    label: "Academic Record",
    shortLabel: "My Record",
    icon: GraduationCap,
  },
] as const

export type StudentPortalSection =
  (typeof STUDENT_PORTAL_SECTIONS)[number]["value"]

export function studentPortalSection(
  value: string | null
): StudentPortalSection {
  return (
    STUDENT_PORTAL_SECTIONS.find((section) => section.value === value)?.value ??
    "overview"
  )
}

export function studentPortalHref(section: StudentPortalSection) {
  return section === "overview" ? "/student" : `/student?section=${section}`
}

export const STUDENT_SUBJECT_SECTIONS = [
  "Attendance",
  "Marks",
  "Assignments",
  "Details",
] as const
export type StudentSubjectSection = (typeof STUDENT_SUBJECT_SECTIONS)[number]

export function studentSubjectSection(
  value: string | null
): StudentSubjectSection {
  return (
    STUDENT_SUBJECT_SECTIONS.find((section) => section === value) ?? "Marks"
  )
}
