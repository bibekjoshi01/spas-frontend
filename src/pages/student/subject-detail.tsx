import { useState } from "react"

import { DialogHeading } from "@/components/dialog-heading"
import { AttendanceMeter } from "@/components/attendance-meter"
import { QueryState } from "@/components/query-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ASSIGNMENT_LABELS,
  EXAM_TYPE_LABELS,
  useGetStudentPortalAttendanceQuery,
  useGetStudentPortalSubjectQuery,
  type AttendanceStatus,
} from "@/lib/api"
import { formatPercentage, formatStatusLabel } from "@/lib/utils"
import {
  STUDENT_SUBJECT_SECTIONS,
  type StudentSubjectSection,
} from "@/lib/constants/student-portal"

import { displayDate } from "./format"

const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
]

const attendanceStyles: Record<AttendanceStatus, string> = {
  PRESENT:
    "border-emerald-600/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  ABSENT:
    "border-rose-600/30 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  LATE: "border-amber-600/30 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  EXCUSED:
    "border-sky-600/30 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
}

export function StudentSubjectDialog({
  enrollment,
  threshold,
  section,
  onSectionChange,
  onOpenAssignment,
  onClose,
}: {
  enrollment: number
  threshold: number
  section: StudentSubjectSection
  onSectionChange: (section: StudentSubjectSection) => void
  onOpenAssignment: (assignment: number) => void
  onClose: () => void
}) {
  const query = useGetStudentPortalSubjectQuery(enrollment)
  const data = query.currentData
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-2rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-4xl sm:p-5 [&>[data-slot=dialog-close]]:size-11">
        <div className="flex shrink-0 flex-wrap items-start gap-2 pr-10">
          <DialogHeading
            title={
              data && !query.error
                ? `${data.class.code} · ${data.class.name}`
                : "My Subject Record"
            }
            help="Your marks, assignments and attendance for this subject."
            className="min-w-0 flex-1 basis-52 pr-0 [&_h2]:line-clamp-2"
          />
          {data && !query.error && (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Badge variant="secondary">
                Semester {data.semester} ·{" "}
                {formatStatusLabel(data.semesterStatus)}
              </Badge>
              <Badge variant="outline">{data.class.creditHours} credits</Badge>
              {data.isRetake && <Badge variant="outline">Retake</Badge>}
            </div>
          )}
        </div>
        {data && !query.error && (
          <nav
            className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4"
            aria-label="Subject record sections"
          >
            {STUDENT_SUBJECT_SECTIONS.map((item) => (
              <Button
                key={item}
                className="min-h-11"
                variant={item === section ? "default" : "outline"}
                aria-pressed={item === section}
                onClick={() => onSectionChange(item)}
              >
                {item}
              </Button>
            ))}
          </nav>
        )}
        <div
          className="min-h-0 overflow-y-auto overscroll-contain"
          role="region"
          aria-label="My Subject Details"
          tabIndex={0}
        >
          <QueryState
            isLoading={query.isLoading}
            error={query.error}
            onRetry={query.refetch}
            loadingLabel="Loading Your Subject Record"
          >
            {data && (
              <div className="space-y-5">
                <p className="text-sm text-muted-foreground">
                  Teacher: {data.class.teacher.fullName || "Name Unavailable"} ·
                  Progress:{" "}
                  {formatPercentage(data.performancePercentage, "Not Recorded")}
                </p>
                {section === "Details" && (
                  <Card className="border">
                    <CardHeader>
                      <CardTitle>Class Schedule</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <p>
                        Semester dates:{" "}
                        {displayDate(data.class.semesterStartDate)} –{" "}
                        {displayDate(data.class.semesterEndDate)}
                      </p>
                      {data.class.meetings.length ? (
                        data.class.meetings.map((meeting, index) => (
                          <p key={index}>
                            {weekdays[meeting.weekday - 1]} ·{" "}
                            {meeting.startTime?.slice(0, 5) ?? "Time Not Set"} –{" "}
                            {meeting.endTime?.slice(0, 5) ?? "Time Not Set"}
                          </p>
                        ))
                      ) : (
                        <p className="text-muted-foreground">
                          {data.class.startTime
                            ? `${data.class.startTime.slice(0, 5)} – ${data.class.endTime?.slice(0, 5) ?? "End Not Set"} · Days Not Set`
                            : "Timetable not set yet."}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )}
                {section === "Marks" && (
                  <section className="space-y-3">
                    <h2 className="font-semibold">My Assessment Marks</h2>
                    {data.assessments.length ? (
                      <>
                        <div className="space-y-3 md:hidden">
                          {data.assessments.map((exam) => (
                            <article
                              key={exam.examId}
                              className="space-y-3 rounded-lg border bg-card p-3"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <h3 className="min-w-0 flex-1 font-medium">
                                  {exam.title}
                                </h3>
                                <Badge
                                  variant={
                                    exam.result === "FAIL" ||
                                    exam.result === "ABSENT"
                                      ? "destructive"
                                      : "secondary"
                                  }
                                >
                                  {exam.result === "NOT_RECORDED"
                                    ? "Not Recorded"
                                    : formatStatusLabel(exam.result)}
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {EXAM_TYPE_LABELS[exam.examType]} ·{" "}
                                {displayDate(exam.examDate)}
                              </p>
                              <dl className="grid grid-cols-2 gap-3 text-sm">
                                <div>
                                  <dt className="text-xs text-muted-foreground">
                                    My Marks
                                  </dt>
                                  <dd className="mt-1 font-semibold">
                                    {exam.isAbsent
                                      ? "Absent"
                                      : exam.marksObtained === null
                                        ? "Not Recorded"
                                        : `${exam.marksObtained} / ${exam.fullMarks}`}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-xs text-muted-foreground">
                                    Pass Marks
                                  </dt>
                                  <dd className="mt-1 font-medium">
                                    {exam.passMarks ?? "Not Set"}
                                  </dd>
                                </div>
                              </dl>
                            </article>
                          ))}
                        </div>
                        <div className="hidden md:block">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Assessment</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>Marks</TableHead>
                                <TableHead>Full Marks</TableHead>
                                <TableHead>Pass Marks</TableHead>
                                <TableHead>Result</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {data.assessments.map((exam) => (
                                <TableRow key={exam.examId}>
                                  <TableCell className="min-w-40 whitespace-normal">
                                    <p className="font-medium">{exam.title}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {EXAM_TYPE_LABELS[exam.examType]}
                                    </p>
                                  </TableCell>
                                  <TableCell>
                                    {displayDate(exam.examDate)}
                                  </TableCell>
                                  <TableCell>
                                    {exam.isAbsent
                                      ? "Absent"
                                      : exam.marksObtained === null
                                        ? "Not Recorded"
                                        : `${exam.marksObtained} / ${exam.fullMarks}`}
                                  </TableCell>
                                  <TableCell>{exam.fullMarks}</TableCell>
                                  <TableCell>
                                    {exam.passMarks ?? "Not Set"}
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant={
                                        exam.result === "FAIL" ||
                                        exam.result === "ABSENT"
                                          ? "destructive"
                                          : "secondary"
                                      }
                                    >
                                      {exam.result === "NOT_RECORDED"
                                        ? "Not Recorded"
                                        : formatStatusLabel(exam.result)}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No assessments published.
                      </p>
                    )}
                  </section>
                )}
                {section === "Assignments" && (
                  <section className="space-y-3">
                    <h2 className="font-semibold">My Assignments</h2>
                    {data.assignments.length ? (
                      data.assignments.map((item) => (
                        <Card key={item.assignmentId} className="border">
                          <CardContent className="space-y-2 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="font-medium">{item.title}</h3>
                              <Badge variant="secondary">
                                {item.status
                                  ? ASSIGNMENT_LABELS[item.status]
                                  : "Not Recorded"}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Assigned {displayDate(item.assignedDate)} · Due{" "}
                              {displayDate(item.dueDate)}
                            </p>
                            {item.remarks && (
                              <p className="text-sm whitespace-pre-wrap">
                                Teacher Feedback: {item.remarks}
                              </p>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="min-h-11 w-full sm:w-auto"
                              onClick={() =>
                                onOpenAssignment(item.assignmentId)
                              }
                            >
                              View Assignment Details
                            </Button>
                          </CardContent>
                        </Card>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No assignments published.
                      </p>
                    )}
                  </section>
                )}
                {section === "Details" && (
                  <Card className="border">
                    <CardHeader>
                      <CardTitle>Class Performance</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {data.classPerformance ? (
                        <>
                          <p className="font-medium">
                            {data.classPerformance.score} / 10
                          </p>
                          {data.classPerformance.remarks && (
                            <p className="text-sm whitespace-pre-wrap">
                              {data.classPerformance.remarks}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            Last Updated{" "}
                            {displayDate(
                              data.classPerformance.updatedAt.slice(0, 10)
                            )}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Not rated yet.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )}
                {section === "Attendance" && (
                  <section className="space-y-3">
                    <h2 className="font-semibold">My Attendance</h2>
                    {data.attendance.percentage === null ? (
                      <p className="text-sm text-muted-foreground">
                        No classes recorded yet.
                      </p>
                    ) : (
                      <AttendanceMeter
                        percentage={data.attendance.percentage}
                        threshold={threshold}
                      />
                    )}
                    <p className="text-xs text-muted-foreground">
                      {data.attendance.held} held · {data.attendance.present}{" "}
                      present · {data.attendance.late} late ·{" "}
                      {data.attendance.absent} absent ·{" "}
                      {data.attendance.excused} excused ·{" "}
                      {data.attendance.unmarked} unmarked
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Unmarked means your teacher has not recorded your
                      attendance for a held class.
                    </p>
                    <AttendanceHistory enrollment={enrollment} />
                  </section>
                )}
              </div>
            )}
          </QueryState>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AttendanceHistory({ enrollment }: { enrollment: number }) {
  const [offset, setOffset] = useState(0)
  const query = useGetStudentPortalAttendanceQuery({ enrollment, offset })
  // currentData prevents a previous page's records appearing under a new page number.
  const data = query.currentData
  return (
    <QueryState
      isLoading={query.isFetching && !data}
      error={query.error}
      onRetry={query.refetch}
      isEmpty={data?.count === 0}
      emptyTitle="No Attendance History"
      emptyMessage="Held classes will appear here after your teacher records attendance."
      skeleton="table"
      loadingLabel="Loading Your Attendance"
    >
      {data && (
        <>
          <div className="space-y-2 md:hidden">
            {data.results.map((row) => (
              <article key={row.id} className="rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">
                      {displayDate(row.date)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Period {row.period}
                    </p>
                  </div>
                  <AttendanceStatusBadge status={row.status} />
                </div>
                {row.excuseReason && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Excuse Reason: {row.excuseReason}
                  </p>
                )}
              </article>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>My Status</TableHead>
                  <TableHead>Excuse Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.results.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{displayDate(row.date)}</TableCell>
                    <TableCell>{row.period}</TableCell>
                    <TableCell>
                      <AttendanceStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {row.excuseReason || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {offset + 1}–{Math.min(offset + 10, data.count)} of {data.count}{" "}
              classes
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                disabled={offset === 0 || query.isFetching}
                onClick={() => setOffset((value) => Math.max(0, value - 10))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                disabled={!data.next || query.isFetching}
                onClick={() => setOffset((value) => value + 10)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </QueryState>
  )
}

function AttendanceStatusBadge({
  status,
}: {
  status: AttendanceStatus | null
}) {
  return (
    <Badge
      variant="outline"
      className={status ? attendanceStyles[status] : undefined}
    >
      {status ? formatStatusLabel(status) : "Unmarked"}
    </Badge>
  )
}
