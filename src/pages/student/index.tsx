import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { BookOpen, CalendarDays, GraduationCap, RefreshCw } from "lucide-react"

import { AttendanceMeter } from "@/components/attendance-meter"
import { AssignmentDetailsDialog } from "@/components/assignment-details-dialog"
import { PageHeader } from "@/components/page-header"
import { QueryState } from "@/components/query-state"
import { Badge } from "@/components/ui/badge"
import { StudentStatusBadge } from "@/components/student-status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  type StudentPortalOverview,
  useGetStudentPortalOverviewQuery,
} from "@/lib/api"
import { formatPercentage, formatStatusLabel } from "@/lib/utils"
import {
  STUDENT_PORTAL_SECTIONS,
  studentPortalHref,
  studentPortalSection,
  studentSubjectSection,
  type StudentSubjectSection,
} from "@/lib/constants/student-portal"

import { StudentSubjectDialog } from "./subject-detail"
import { StudentAssignments } from "./assignments"

const lifecycle = {
  RUNNING: "Current",
  UPCOMING: "Upcoming",
  COMPLETED: "Completed",
}

import { displayDate } from "./format"

export default function StudentDashboard() {
  const query = useGetStudentPortalOverviewQuery()
  const data = query.currentData
  const [params, setParams] = useSearchParams()
  const section = studentPortalSection(params.get("section"))
  const [semester, setSemester] = useState("all")
  const [search, setSearch] = useState("")
  const selected = Number(params.get("subject")) || null
  const selectedAssignment = Number(params.get("assignment")) || null
  const openSubject = (
    enrollment: number,
    detail: StudentSubjectSection = "Marks"
  ) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.set("subject", String(enrollment))
      next.set("detail", detail)
      next.delete("assignment")
      return next
    })
  }
  const openAssignment = (assignment: number) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.set("assignment", String(assignment))
      next.delete("subject")
      next.delete("detail")
      return next
    })
  }
  const closeDetails = () => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete("subject")
        next.delete("detail")
        next.delete("assignment")
        return next
      },
      { replace: true }
    )
  }
  const subjects =
    data?.subjects.filter(
      (row) =>
        (semester === "all" || String(row.batchSemester) === semester) &&
        `${row.class.code} ${row.class.name}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())
    ) ?? []
  const semesterOptions = [
    ...new Map(data?.subjects.map((row) => [row.batchSemester, row])).values(),
  ]
  const current =
    data?.subjects.filter(
      (row) => row.semesterStatus === "RUNNING" && row.isActive
    ) ?? []
  const scores = current
    .map((row) => row.performancePercentage)
    .filter((value): value is number => value !== null)
  const below = current.filter((row) => row.attendance.eligible === false)
  const threshold = Number(data?.policy.attendanceEligibilityThreshold ?? 75)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 [overflow-wrap:anywhere] md:p-5">
      <PageHeader
        title="My Student Portal"
        description={
          data
            ? `${data.student.fullName} · ${data.student.programName} · Roll ${data.student.rollNumber}`
            : "Your academic record and class progress"
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw className="size-4" aria-hidden />
            Refresh
          </Button>
        }
      />
      <nav
        className="hidden grid-cols-4 gap-2 md:grid"
        aria-label="Student portal sections"
      >
        {STUDENT_PORTAL_SECTIONS.map((item) => (
          <Button
            key={item.value}
            asChild
            className="min-h-11 whitespace-normal"
            variant={section === item.value ? "default" : "outline"}
          >
            <Link
              to={studentPortalHref(item.value)}
              aria-current={section === item.value ? "page" : undefined}
            >
              {item.label}
            </Link>
          </Button>
        ))}
      </nav>
      <QueryState
        isLoading={query.isLoading}
        isFetching={query.isFetching && !query.isLoading}
        loadingLabel="Loading Your Student Record"
        refreshLabel="Updating Your Student Record"
        error={query.error}
        onRetry={query.refetch}
        skeleton="stats"
      >
        {data && (
          <div className="space-y-5">
            <section
              className="rounded-lg border bg-card p-4"
              aria-label="My Student Identity"
            >
              <p className="text-xs font-medium text-muted-foreground">
                My Student Portal
              </p>
              <h2 className="mt-1 text-lg font-semibold">
                {data.student.fullName}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {data.student.programName} · Batch {data.student.batchYear}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Roll {data.student.rollNumber} · As of{" "}
                {displayDate(data.asOfDate)}
              </p>
            </section>
            {section === "assignments" && (
              <StudentAssignments
                overview={data}
                onOpenAssignment={openAssignment}
              />
            )}
            {section === "overview" && (
              <>
                <section
                  className="grid grid-cols-3 gap-2 sm:gap-3"
                  aria-label="My Current Progress"
                >
                  <Metric
                    icon={BookOpen}
                    label="Current Subjects"
                    value={String(current.length)}
                  />
                  <Metric
                    icon={GraduationCap}
                    label="Current Performance"
                    value={formatPercentage(
                      scores.length
                        ? scores.reduce((sum, value) => sum + value, 0) /
                            scores.length
                        : null,
                      "Not Recorded"
                    )}
                  />
                  <Metric
                    icon={CalendarDays}
                    label="Attendance Alerts"
                    value={String(below.length)}
                  />
                </section>
                <Card>
                  <CardHeader>
                    <CardTitle>Current Attendance</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Each subject requires {formatPercentage(threshold)}{" "}
                      attendance. Present and late classes count as attended;
                      excused absences do not.
                    </p>
                    {!current.length && (
                      <p className="text-sm text-muted-foreground">
                        No current subjects. You can still view previous and
                        upcoming subjects.
                      </p>
                    )}
                    {current.map((row) => (
                      <div
                        key={row.enrollment}
                        className="space-y-2 rounded-lg border p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            className="min-h-11 min-w-0 flex-1 text-left text-sm font-medium text-primary hover:underline"
                            onClick={() =>
                              openSubject(row.enrollment, "Attendance")
                            }
                          >
                            {row.class.code} · {row.class.name}
                          </button>
                          <Badge
                            variant={
                              row.attendance.eligible === false
                                ? "destructive"
                                : "secondary"
                            }
                          >
                            {row.attendance.eligible === null
                              ? "Not Recorded"
                              : row.attendance.eligible
                                ? "Eligible"
                                : "Below Requirement"}
                          </Badge>
                        </div>
                        {row.attendance.percentage !== null && (
                          <AttendanceMeter
                            percentage={row.attendance.percentage}
                            threshold={threshold}
                          />
                        )}
                        <p className="text-xs text-muted-foreground">
                          {row.attendance.present + row.attendance.late}{" "}
                          attended / {row.attendance.held} held ·{" "}
                          {row.attendance.unmarked} unmarked
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <div className="grid gap-4 md:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Upcoming Assessments</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="space-y-3">
                        {current.flatMap((row) =>
                          row.assessments
                            .filter(
                              (exam) =>
                                exam.examDate && exam.examDate >= data.asOfDate
                            )
                            .map((exam) => (
                              <li key={`${row.enrollment}-${exam.examId}`}>
                                <button
                                  className="min-h-11 py-2 text-left text-sm leading-snug font-medium text-primary hover:underline"
                                  onClick={() => openSubject(row.enrollment)}
                                >
                                  {exam.title} · {row.class.code}
                                </button>
                                <p className="text-xs text-muted-foreground">
                                  {displayDate(exam.examDate)} ·{" "}
                                  {exam.fullMarks} full marks
                                </p>
                              </li>
                            ))
                        )}
                        {!current.some((row) =>
                          row.assessments.some(
                            (exam) =>
                              exam.examDate && exam.examDate >= data.asOfDate
                          )
                        ) && (
                          <li className="text-sm text-muted-foreground">
                            No upcoming assessments scheduled.
                          </li>
                        )}
                      </ul>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>Assignments to Follow Up</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="mb-3 text-xs text-muted-foreground">
                        Status reflects your teacher’s latest record.
                      </p>
                      <ul className="space-y-3">
                        {current.flatMap((row) =>
                          row.assignments
                            .filter((item) => item.status !== "DONE")
                            .map((item) => (
                              <li
                                key={`${row.enrollment}-${item.assignmentId}`}
                              >
                                <button
                                  className="min-h-11 py-2 text-left text-sm leading-snug font-medium text-primary hover:underline"
                                  onClick={() =>
                                    openAssignment(item.assignmentId)
                                  }
                                >
                                  {item.title} · {row.class.code}
                                </button>
                                <p className="text-xs text-muted-foreground">
                                  {item.dueDate
                                    ? `Due ${displayDate(item.dueDate)}${item.dueDate < data.asOfDate ? " · Past Due Date" : ""}`
                                    : "No Due Date"}{" "}
                                  ·{" "}
                                  {item.status
                                    ? formatStatusLabel(item.status)
                                    : "Not Recorded"}
                                </p>
                              </li>
                            ))
                        )}
                        {!current.some((row) =>
                          row.assignments.some((item) => item.status !== "DONE")
                        ) && (
                          <li className="text-sm text-muted-foreground">
                            No assignments need follow up.
                          </li>
                        )}
                      </ul>
                    </CardContent>
                  </Card>
                </div>
                <p className="text-xs text-muted-foreground">
                  Progress uses your recorded work and the college’s weights. It
                  is not a final university grade. Contact your teacher about
                  missing or incorrect marks.
                </p>
              </>
            )}
            {section === "subjects" && (
              <>
                <div className="flex flex-wrap gap-3">
                  <Input
                    aria-label="Search my subjects"
                    placeholder="Search Subject Name or Code"
                    className="min-h-11 sm:max-w-xs"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <Select value={semester} onValueChange={setSemester}>
                    <SelectTrigger
                      className="min-h-11 w-full sm:w-64"
                      aria-label="Filter by semester"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Semesters</SelectItem>
                      {semesterOptions.map((row) => (
                        <SelectItem
                          key={row.batchSemester}
                          value={String(row.batchSemester)}
                        >
                          Semester {row.semester} · Batch {row.class.batchYear}{" "}
                          · {lifecycle[row.semesterStatus]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!subjects.length && (
                  <Card>
                    <CardContent className="p-6 text-sm text-muted-foreground">
                      {data.subjects.length
                        ? "No subjects match your filters."
                        : "Your subjects will appear once your college enrolls you in a class."}
                    </CardContent>
                  </Card>
                )}
                {(["RUNNING", "UPCOMING", "COMPLETED"] as const).map(
                  (status) => {
                    const rows = subjects.filter(
                      (row) => row.semesterStatus === status
                    )
                    if (!rows.length) return null
                    return (
                      <section key={status} className="space-y-3">
                        <h2 className="font-heading text-lg font-bold">
                          {lifecycle[status]} Subjects
                        </h2>
                        <div className="grid gap-3 md:grid-cols-2">
                          {rows.map((row) => (
                            <Card key={row.enrollment} className="border">
                              <CardHeader>
                                <div className="flex flex-wrap gap-2">
                                  <Badge variant="secondary">
                                    Semester {row.semester}
                                  </Badge>
                                  {row.isRetake && (
                                    <Badge variant="outline">Retake</Badge>
                                  )}
                                  {!row.isActive && (
                                    <Badge variant="outline">
                                      Inactive Enrollment
                                    </Badge>
                                  )}
                                </div>
                                <CardTitle className="leading-snug">
                                  {row.class.code} · {row.class.name}
                                </CardTitle>
                                <p className="text-sm text-muted-foreground">
                                  {row.class.teacher.fullName ||
                                    "Teacher name unavailable"}{" "}
                                  · {row.class.creditHours} credits
                                </p>
                              </CardHeader>
                              <CardContent className="space-y-3">
                                <p className="text-sm">
                                  Progress:{" "}
                                  {formatPercentage(
                                    row.performancePercentage,
                                    "Not Recorded"
                                  )}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {row.assessments.length} assessments ·{" "}
                                  {row.assignments.length} assignments
                                </p>
                                <Button
                                  variant="outline"
                                  className="min-h-11 w-full"
                                  onClick={() => openSubject(row.enrollment)}
                                >
                                  View Marks and Details
                                </Button>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </section>
                    )
                  }
                )}
              </>
            )}
            {section === "record" && <AcademicRecord data={data} />}
          </div>
        )}
      </QueryState>
      {selected !== null && data && !query.error && (
        <StudentSubjectDialog
          key={selected}
          enrollment={selected}
          threshold={threshold}
          section={studentSubjectSection(params.get("detail"))}
          onSectionChange={(nextSection) =>
            setParams(
              (previous) => {
                const next = new URLSearchParams(previous)
                next.set("detail", nextSection)
                return next
              },
              { replace: true }
            )
          }
          onOpenAssignment={openAssignment}
          onClose={closeDetails}
        />
      )}
      {selectedAssignment !== null && data && !query.error && (
        <AssignmentDetailsDialog
          key={selectedAssignment}
          assignmentId={selectedAssignment}
          student
          onClose={closeDetails}
        />
      )}
    </div>
  )
}

function AcademicRecord({ data }: { data: StudentPortalOverview }) {
  const student = data.student
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>My Student Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries({
              Name: student.fullName,
              "Roll Number": student.rollNumber,
              "Registration Number": student.registrationNumber,
              Department: student.departmentName,
              Program: student.programName,
              "Admission Batch": String(student.batchYear),
              Status: <StudentStatusBadge status={student.status} />,
              Email: student.email,
              Phone: student.phoneNo,
              "Alternate Phone": student.alternatePhoneNo,
              Gender: student.gender,
              "Date of Birth": student.dateOfBirth
                ? displayDate(student.dateOfBirth)
                : "",
            }).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm font-medium break-words">
                  {value || "Not Provided"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs text-muted-foreground">
            Contact your college administrator to correct these details.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Semester Progression</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.semesters.length ? (
            data.semesters.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    Semester {row.semester} · Batch {row.batchYear}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {displayDate(row.startDate)} – {displayDate(row.endDate)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Badge variant="secondary">
                    {lifecycle[row.semesterStatus]}
                  </Badge>
                  <Badge variant="outline">
                    {formatStatusLabel(row.status)}
                  </Badge>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No semester progression recorded yet. Your subject enrollments are
              shown separately.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType
  label: string
  value: string
}) {
  return (
    <Card className="border py-0">
      <CardContent className="flex min-w-0 flex-col items-start gap-2 p-3 sm:flex-row sm:items-center">
        <Icon className="size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  )
}
