/* global process */
import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createServer } from "vite"
import { openBrowser, pause } from "./qa/browser.mjs"
import { startBackend } from "./qa/backend.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const backend = await startBackend(root, "academic_workflow_e2e.py")
const fixture = backend.fixture
const apiRoot = `http://127.0.0.1:${fixture.port}/api/v1/internal/`
const server = await createServer({
  root,
  define: {
    "import.meta.env.VITE_API_URL": JSON.stringify(
      `http://${fixture.apiHost}:${fixture.port}/api/v1/internal/`
    ),
  },
  server: {
    host: "127.0.0.1",
    port: 0,
    strictPort: false,
    hmr: { overlay: false },
  },
})
let browser
const call = async (
  path,
  { token, body, method = body ? "POST" : "GET" } = {}
) => {
  const response = await fetch(apiRoot + path, {
    method,
    headers: {
      Host: fixture.apiHost,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  })
  const text = await response.text()
  assert(
    response.headers.get("content-type")?.includes("json"),
    `${method} ${path}: ${response.status} ${text.slice(0, 300)}`
  )
  const data = JSON.parse(text)
  return { status: response.status, data }
}
const login = async (persona, password = "E2eOnly!234") => {
  const result = await call("user-mod/account/login", {
    body: { persona, password },
  })
  assert.equal(result.status, 200, JSON.stringify(result.data))
  return result.data.tokens.access
}
try {
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await openBrowser()
  const { send, evaluate, wait } = browser
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  const go = async (path) => {
    await send("Page.navigate", { url: origin + path })
  }
  const clickSelector = async (selector) => {
    const point = await evaluate(
      `(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`
    )
    assert(point, `Missing click target: ${selector}`)
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      clickCount: 1,
      ...point,
    })
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
      ...point,
    })
  }
  const click = async (text) => {
    await wait(
      `Boolean([...document.querySelectorAll('button,a')].find(e=>e.getClientRects().length&&e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled))`,
      `Clickable ${text}`
    )
    await evaluate(
      `[...document.querySelectorAll('button,a')].find(e=>e.getClientRects().length&&e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled).click()`
    )
  }
  const fill = async (selector, value) => {
    await wait(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)
    await evaluate(
      `(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`
    )
  }
  const uiLogin = async (persona, password = "E2eOnly!234") => {
    await go("/login")
    await fill("#persona", persona)
    await fill("#password", password)
    await click("Sign In")
    await wait(
      "location.pathname!=='/login'&&Boolean(document.querySelector('main'))",
      "Authenticated workspace"
    )
  }
  const uiLogout = async () => {
    await wait(
      "Boolean(document.querySelector('[data-sidebar=menu-button][data-size=lg]'))"
    )
    await clickSelector("[data-sidebar=menu-button][data-size=lg]")
    await wait(
      "Boolean([...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()==='Logout'))"
    )
    await evaluate(
      "[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()==='Logout').click()"
    )
    await wait("location.pathname==='/login'")
  }
  await uiLogin("e2e-admin")
  const admin = await login("e2e-admin")
  await go("/people/students")
  await click("Import")
  await evaluate(
    `document.querySelector('[aria-label="Batch to import into"]').click()`
  )
  await wait("Boolean(document.querySelector('[role=option]'))")
  await evaluate(`document.querySelector('[role=option]').click()`)
  const csv =
    "roll_number,first_name,last_name,email\nQA-001,Amira,Student,amira@example.test\nQA-002,Peer,Private,peer@example.test\n"
  await evaluate(
    `(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(csv)}],'students.csv',{type:'text/csv'}));const input=document.querySelector('input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`
  )
  await wait(
    "document.body.textContent.includes('Ready to Import')||document.body.textContent.includes('Import 2')",
    "Real import preview"
  )
  assert.equal(
    (await call("students-mod/students?limit=0", { token: admin })).data.count,
    fixture.loadStudents,
    "Preview wrote student rows"
  )
  const importCaption = await evaluate(
    `(()=>{const b=[...document.querySelectorAll('[role=dialog] button')].find(e=>e.textContent.trim().startsWith('Import')&&!e.disabled);return b?.textContent.trim()})()`
  )
  assert(importCaption, "Missing commit action")
  await click(importCaption)
  await wait("!document.querySelector('[role=dialog]')", "Import committed")
  const students = (
    await call("students-mod/students?limit=0", { token: admin })
  ).data.results
  assert.equal(students.length, fixture.loadStudents + 2)
  const student = students.find((row) => row.rollNumber === "QA-001")
  const peer = students.find((row) => row.rollNumber === "QA-002")
  assert(student && peer)
  for (const [path, body] of [
    [
      "students-mod/semester-enrollments/bulk",
      {
        batchSemester: fixture.semester,
        students: students
          .filter((r) => r.rollNumber.startsWith("QA-"))
          .map((r) => r.id),
      },
    ],
    [
      "students-mod/subject-enrollments/bulk",
      {
        allocation: fixture.allocation,
        students: students
          .filter((r) => r.rollNumber.startsWith("QA-"))
          .map((r) => r.id),
      },
    ],
  ])
    assert.equal((await call(path, { token: admin, body })).status, 201)
  assert.equal(
    (
      await call("students-mod/settings/student-portal", {
        token: admin,
        body: { loginEnabled: true },
        method: "PUT",
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call("user-mod/account/login", {
        body: { persona: student.username, password: student.rollNumber },
      })
    ).status,
    400
  )
  await uiLogout()
  await uiLogin("e2e-teacher")
  const teacher = await login("e2e-teacher")
  await go(`/attendance/${fixture.allocation}/2026-01-09`)
  await click("All Present")
  await click("Save Attendance")
  await wait("document.body.textContent.includes('Saved')", "Attendance saved")
  const roster = (
    await call(`performance-mod/roster?allocation=${fixture.allocation}`, {
      token: teacher,
    })
  ).data
  const attendanceBody = {
    allocation: fixture.allocation,
    date: "2026-01-09",
    period: 1,
    entries: roster.map((r) => ({
      enrollment: r.enrollment,
      status: "PRESENT",
    })),
  }
  const simultaneous = await Promise.all(
    [1, 2].map(() =>
      call("performance-mod/attendance-sessions", {
        token: teacher,
        body: attendanceBody,
      })
    )
  )
  assert(
    simultaneous.every((r) => r.status === 201),
    JSON.stringify(simultaneous)
  )
  assert.equal(
    simultaneous[0].data.id,
    simultaneous[1].data.id,
    "Concurrent retries duplicated a session"
  )
  const sessions = (
    await call(
      `performance-mod/attendance-sessions?allocation=${fixture.allocation}`,
      { token: teacher }
    )
  ).data
  assert.equal(sessions.count, 1)
  await go(`/assessments?class=${fixture.allocation}`)
  await click("Add Assessment")
  await fill("#exam-title", "Workflow Verification Exam")
  await fill("#exam-pass", "8")
  await click("Create Exam")
  await wait("!document.querySelector('[role=dialog]')")
  await click("Enter Marks")
  await fill('[aria-label="Marks for Amira Student"]', "16")
  await fill('[aria-label="Marks for Peer Private"]', "9")
  await click("Save Marks")
  await wait("!document.querySelector('[role=dialog]')", "Marks saved")
  const exams = (
    await call(
      `performance-mod/internal-exams?allocation=${fixture.allocation}`,
      { token: teacher }
    )
  ).data.results
  const marks = (
    await call(`performance-mod/internal-exams/${exams[0].id}/marks`, {
      token: teacher,
    })
  ).data
  assert.equal(
    Number(
      marks.find(
        (m) =>
          m.enrollment ===
          roster.find((r) => r.studentId === student.id)?.enrollment
      )?.marksObtained
    ),
    16
  )
  const repeatedMarks = await Promise.all(
    [1, 2].map(() =>
      call(`performance-mod/internal-exams/${exams[0].id}/marks`, {
        token: teacher,
        body: {
          entries: marks.map((mark) => ({
            enrollment: mark.enrollment,
            marksObtained: mark.marksObtained,
            isAbsent: mark.isAbsent,
          })),
        },
      })
    )
  )
  assert(
    repeatedMarks.every((r) => r.status === 201),
    JSON.stringify(repeatedMarks)
  )
  assert.equal(
    (
      await call(`performance-mod/internal-exams/${exams[0].id}/marks`, {
        token: teacher,
      })
    ).data.length,
    2
  )

  const reportingTeacher = await login("e2e-other")
  const latencies = []
  let bytes = 0
  for (let sample = 0; sample < 5; sample++) {
    const started = performance.now()
    const report = await call(
      `performance-mod/analytics/classes/${fixture.otherAllocation}/students`,
      { token: reportingTeacher }
    )
    latencies.push(Math.round(performance.now() - started))
    assert.equal(report.status, 200)
    assert.equal(report.data.length, fixture.loadStudents)
    assert(
      report.data.every(
        (row) =>
          row.attendance.held === fixture.loadSessions &&
          row.attendance.attended === 45
      )
    )
    bytes = new TextEncoder().encode(JSON.stringify(report.data)).length
  }
  console.log(
    `Reporting baseline: ${JSON.stringify({ students: fixture.loadStudents, sessions: fixture.loadSessions, records: fixture.loadStudents * fixture.loadSessions, responseBytes: bytes, requestMs: latencies })}`
  )
  await uiLogout()
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await go("/forgot-password")
  await fill("#reset-persona", student.username)
  await click("Send Verification Code")
  await wait(
    "Boolean(document.querySelector('#verification-code'))||Boolean(document.querySelector('[autocomplete=one-time-code]'))"
  )
  const files = await readdir(fixture.mailbox)
  assert.equal(files.length, 1)
  const mail = await readFile(join(fixture.mailbox, files[0]), "utf8")
  const code = mail.match(/code is:\s*(\d{6})/i)[1]
  await fill('[autocomplete="one-time-code"]', code)
  await click("Verify Code")
  await fill("#new-password", "PrivateStudent!7829")
  await fill("#confirm-password", "PrivateStudent!7829")
  await click("Reset Password")
  await wait(
    "document.body.textContent.includes('Password Updated')||document.body.textContent.includes('Password Reset')"
  )
  await uiLogin(student.username, "PrivateStudent!7829")
  await wait(
    "location.pathname==='/student'&&document.body.textContent.includes('Data Structures 1')"
  )
  assert(
    !(await evaluate("document.body.textContent.includes('Peer Private')")),
    "Peer data appeared in student UI"
  )
  const token = await login(student.username, "PrivateStudent!7829")
  const subjects = (
    await call("performance-mod/student-portal/overview", { token })
  ).data
  const subjectRows = subjects.subjects
  assert.equal(subjectRows.length, 1)
  assert.equal(subjectRows[0].attendance.present, 1)
  await go("/student?section=subjects")
  await click("View Marks and Details")
  await wait("Boolean(document.querySelector('[role=dialog]'))")
  await wait(
    "document.querySelector('[role=dialog]')?.textContent.includes('Workflow Verification Exam')"
  )
  assert(
    await evaluate(
      "document.querySelector('[role=dialog]').textContent.includes('16')"
    ),
    "Saved assessment mark missing from student details"
  )
  const peerEnrollment = roster.find(
    (r) => r.rollNumber === "QA-002"
  ).enrollment
  assert.equal(
    (
      await call(`performance-mod/student-portal/subjects/${peerEnrollment}`, {
        token,
      })
    ).status,
    404
  )
  assert.equal((await call("students-mod/students", { token })).status, 403)
  assert.equal(
    (
      await call(
        `performance-mod/analytics/classes/${fixture.allocation}/students`,
        { token }
      )
    ).status,
    403
  )
  await call("students-mod/settings/student-portal", {
    token: admin,
    body: { loginEnabled: false },
    method: "PUT",
  })
  await evaluate("window.dispatchEvent(new Event('focus'))")
  await wait(
    "!document.body.textContent.includes('Data Structures 1')",
    "Revocation clears protected student data"
  )
  assert.equal(
    (await call("performance-mod/student-portal/overview", { token })).status,
    403
  )
  assert.deepEqual(browser.errors, [])
  console.log(
    "Passed: real UI login/import preview+commit, enrollment APIs, teacher attendance and marks UI, concurrent attendance retry safety, emailed-code student setup, mobile own-only portal, peer-ID denials, staff API denials and live revocation clearing. Django/PostgreSQL and application HTTP clients were real; email used an isolated file mailbox."
  )
} catch (error) {
  console.error(backend.log())
  throw error
} finally {
  await browser?.close()
  await server.close()
  await backend.close()
}
