import { createRoot } from "react-dom/client"
import { Provider } from "react-redux"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import axios, { AxiosError } from "axios"
import Cookies from "js-cookie"
import MainLayout from "@/components/layout/main-layout"
import { ThemeProvider } from "@/components/theme-provider"
import PermissionGuard from "@/routes/permission-guard"
import AcademicCalendar from "@/pages/academics/calendar"
import { DEFAULT_CALENDAR_THEME } from "@/lib/api/academics.api"

window.requests = []
window.studentAccount = 1
const subject = {
  enrollment: 41,
  batchSemester: 3,
  semester: 3,
  semesterStatus: "RUNNING",
  isRetake: false,
  isActive: true,
  class: {
    id: 11,
    allocation: 11,
    subjectId: 7,
    code: "CSC201",
    name: "Data Structures",
    creditHours: 3,
    program: "B.Sc. CSIT",
    programCode: "BSCCSIT",
    semester: 3,
    semesterStatus: "RUNNING",
    semesterStartDate: "2026-01-01",
    semesterEndDate: null,
    batchYear: 2079,
    startTime: null,
    endTime: null,
    teacher: { fullName: "Test Teacher" },
    meetings: [{ weekday: 1, startTime: "10:00:00", endTime: "11:00:00" }],
  },
  attendance: {
    held: 12,
    present: 8,
    late: 1,
    absent: 1,
    excused: 1,
    unmarked: 1,
    percentage: 75,
    eligible: true,
  },
  assessments: [
    {
      examId: 1,
      title: "Zero score exam",
      examType: "UNIT_TEST",
      examDate: "2026-01-09",
      fullMarks: 10,
      passMarks: 4,
      marksObtained: "0.00",
      isAbsent: false,
      result: "FAIL",
    },
    {
      examId: 2,
      title: "Pending score exam",
      examType: "FIRST_TERM",
      examDate: "2026-10-12",
      fullMarks: 50,
      passMarks: 20,
      marksObtained: null,
      isAbsent: false,
      result: "NOT_RECORDED",
    },
    {
      examId: 3,
      title: "Absent exam",
      examType: "OTHER",
      examDate: "2026-01-09",
      fullMarks: 10,
      passMarks: null,
      marksObtained: null,
      isAbsent: true,
      result: "ABSENT",
    },
  ],
  assignments: [
    {
      assignmentId: 1,
      title: "Tree project",
      assignedDate: "2026-01-09",
      dueDate: "2026-10-03",
      status: "PARTIAL",
      remarks: "Finish your own diagrams",
    },
  ],
  classPerformance: {
    score: 8,
    remarks: "Good progress",
    updatedAt: "2026-10-02T10:00:00Z",
  },
  performancePercentage: 55,
}
const overview = {
  asOfDate: "2026-10-04",
  student: {
    id: 9,
    firstName: "Student",
    middleName: "",
    lastName: "Thapa",
    fullName: "Student Thapa",
    rollNumber: "01",
    registrationNumber: "REG-001",
    departmentName: "Computer Science",
    programName: "B.Sc. CSIT",
    programCode: "BSCCSIT",
    batchYear: 2079,
    status: "STUDYING",
    gender: "",
    dateOfBirth: null,
    email: "student@example.invalid",
    phoneNo: "",
    alternatePhoneNo: "",
  },
  semesters: [
    {
      id: 1,
      batchSemester: 3,
      semester: 3,
      semesterStatus: "RUNNING",
      batchYear: 2079,
      status: "ACTIVE",
      isActive: true,
      startDate: "2026-01-01",
      endDate: null,
    },
  ],
  subjects: [
    subject,
    {
      ...subject,
      enrollment: 42,
      batchSemester: 2,
      semester: 2,
      semesterStatus: "COMPLETED",
      class: { ...subject.class, code: "CSC101", name: "Historical Class" },
      attendance: { ...subject.attendance, percentage: 10, eligible: false },
      performancePercentage: 10,
    },
  ],
  policy: {
    attendanceWeight: 20,
    assessmentWeight: 40,
    assignmentWeight: 30,
    classPerformanceWeight: 10,
    attendanceEligibilityThreshold: "75.00",
    updatedAt: null,
  },
}
const personalSubject = (row) =>
  window.longNames
    ? { ...row, class: { ...row.class, name: "AdvancedComputing".repeat(12) } }
    : row
axios.defaults.adapter = async (config) => {
  const requestAccount = window.studentAccount
  window.requests.push(config.url)
  const response = (data, status = 200) => ({
    data,
    status,
    statusText: "OK",
    headers: {},
    config,
  })
  if (window.denied)
    throw new AxiosError(
      "Portal access revoked",
      "ERR_BAD_REQUEST",
      config,
      undefined,
      response({ detail: "Portal access revoked" }, 403)
    )
  if (config.url.endsWith("/overview")) {
    if (window.holdOverview)
      await new Promise((resolve) => {
        window.releaseOverview = resolve
      })
    const personal =
      requestAccount === 2
        ? {
            ...overview,
            student: {
              ...overview.student,
              id: 10,
              fullName: "Second Student",
              rollNumber: "02",
              registrationNumber: "REG-002",
            },
            subjects: [],
          }
        : overview
    return response(
      window.empty
        ? { ...personal, subjects: [], semesters: [] }
        : { ...personal, subjects: personal.subjects.map(personalSubject) }
    )
  }
  if (requestAccount === 2 && !config.url.endsWith("/calendar/year"))
    throw new AxiosError(
      "Not found",
      "ERR_BAD_REQUEST",
      config,
      undefined,
      response({ detail: "Not found." }, 404)
    )
  if (config.url.endsWith("/subjects/41"))
    return response(personalSubject(subject))
  if (config.url.endsWith("/subjects/42"))
    return response(personalSubject(overview.subjects[1]))
  if (config.url.endsWith("/assignments/1"))
    return response({
      ...subject.assignments[0],
      subjectCode: subject.class.code,
      subjectName: subject.class.name,
      teacherName: subject.class.teacher.fullName,
      description: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Complete your tree diagrams." }],
          },
        ],
      },
      attachments: [],
    })
  if (config.url.endsWith("/calendar/year"))
    return response({
      system: "BS",
      year: 2083,
      minYear: 2070,
      maxYear: 2090,
      weekendDays: [6],
      theme: DEFAULT_CALENDAR_THEME,
      months: [
        {
          index: 1,
          name: "Baisakh",
          nameNepali: "वैशाख",
          days: [
            {
              date: "2026-04-14",
              day: 1,
              dayLabel: "१",
              weekday: 2,
              isWeekend: false,
              entries: [],
            },
          ],
        },
      ],
    })
  if (config.url.endsWith("/subjects/41/attendance")) {
    const offset = Number(config.params?.offset || 0)
    return response({
      count: 12,
      previous: offset ? "previous" : null,
      next: offset ? null : "next",
      results: Array.from({ length: offset ? 2 : 10 }, (_, index) => ({
        id: offset + index + 1,
        date: "2026-01-09",
        period: 1,
        status: index === 0 ? null : "PRESENT",
        excuseReason: "",
      })),
    })
  }
  throw new Error(`Unexpected portal request: ${config.url}`)
}
const { axiosInstance } = await import("/src/lib/redux/axios.ts")
axiosInstance.defaults.adapter = axios.defaults.adapter
localStorage.clear()
Cookies.set("access", "test-student-access")
Cookies.set("refresh", "test-student-refresh")
const { store, persistor } = await import("/src/lib/redux/store.ts")
await new Promise((resolve) => {
  if (persistor.getState().bootstrapped) resolve()
  else {
    const stop = persistor.subscribe(() => {
      if (persistor.getState().bootstrapped) {
        stop()
        resolve()
      }
    })
  }
})
const { default: StudentDashboard } =
  await import("/src/pages/student/index.tsx")
const { rootAPI } = await import("/src/lib/redux/api-slice.ts")
const { logoutSuccess, setProfile } =
  await import("/src/pages/auth/redux/auth.slice.ts")
const profile = (id = window.studentAccount) => ({
  id,
  uuid: `student-${id}`,
  username: `student.${id}`,
  fullName: id === 2 ? "Second Student" : "Student Thapa",
  firstName: "Student",
  lastName: "Thapa",
  middleName: "",
  email: `student.${id}@example.invalid`,
  isSuperuser: false,
  roles: [{ id: 2, name: "Student", codename: "STUDENT" }],
  permissions: [],
  mustChangePassword: false,
  assignmentAiEnabled: false,
})
window.switchStudent = (id) => {
  window.studentAccount = id
  Cookies.set("access", `test-student-access-${id}`)
  Cookies.set("refresh", `test-student-refresh-${id}`)
  store.dispatch(setProfile(profile(id)))
}
window.grantStaffFlags = () =>
  store.dispatch(
    setProfile({
      ...profile(),
      isSuperuser: true,
      permissions: ["view_student"],
      roles: [
        ...profile().roles,
        { id: 3, name: "Teacher", codename: "TEACHER" },
      ],
    })
  )
let root, router
window.mount = (path = "/student") => {
  root?.unmount()
  router?.dispose()
  store.dispatch(rootAPI.util.resetApiState())
  store.dispatch(setProfile(profile()))
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById("root"))
  router = createMemoryRouter(
    [
      {
        element: <MainLayout />,
        children: [
          {
            path: "/student",
            element: (
              <PermissionGuard role="STUDENT">
                <StudentDashboard />
              </PermissionGuard>
            ),
          },
          { path: "/academics/calendar", element: <AcademicCalendar /> },
          {
            path: "/people/students",
            element: (
              <PermissionGuard permission="view_student">
                <p data-staff-content>Staff student directory</p>
              </PermissionGuard>
            ),
          },
        ],
      },
    ],
    { initialEntries: [path] }
  )
  window.portalNavigate = (path) => router.navigate(path)
  window.portalBack = () => router.navigate(-1)
  window.portalLocation = () =>
    router.state.location.pathname + router.state.location.search
  root.render(
    <Provider store={store}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </Provider>
  )
}
window.logoutCache = () => {
  store.dispatch(logoutSuccess())
  return Object.keys(store.getState()[rootAPI.reducerPath].queries).length
}
window.refetchPortal = () =>
  store.dispatch(rootAPI.util.invalidateTags(["StudentPortal"]))
window.mount()
window.ready = true
