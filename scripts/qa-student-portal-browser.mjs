/* global process, Buffer */
import { createServer } from "vite"
import { fileURLToPath } from "node:url"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawn } from "node:child_process"
import { mkdtemp, writeFile } from "node:fs/promises"
import assert from "node:assert/strict"
const root = fileURLToPath(new URL("../", import.meta.url))
const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 3199, strictPort: true },
  plugins: [
    {
      name: "export-check",
      configureServer(server) {
        server.middlewares.use("/export-check", (_req, res) => {
          res.setHeader("Content-Type", "text/html")
          res.end(
            `<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><link rel="stylesheet" href="/src/index.css"></head><body><script type="module">import RefreshRuntime from "/@react-refresh"; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module">import '/scripts/qa/student-portal-harness.jsx';</script></body></html>`
          )
        })
      },
    },
  ],
})
await server.listen()
const profile = await mkdtemp(join(tmpdir(), "spas-qa-chrome-"))
const browser = spawn(
  process.env.CHROME_BIN ||
    (process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : "google-chrome"),
  [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=9239",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" }
)
let socket
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  let targets
  for (let i = 0; i < 50; i++) {
    try {
      targets = await (await fetch("http://127.0.0.1:9239/json")).json()
      break
    } catch {
      await pause(200)
    }
  }
  assert(targets, "Browser did not start")
  socket = new WebSocket(
    targets.find((t) => t.type === "page").webSocketDebuggerUrl
  )
  await new Promise((r) => socket.addEventListener("open", r, { once: true }))
  let id = 0
  const pending = new Map()
  socket.addEventListener("message", (e) => {
    const m = JSON.parse(e.data)
    if (pending.has(m.id)) {
      pending.get(m.id)(m)
      pending.delete(m.id)
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id
      pending.set(n, (m) => (m.error ? reject(m.error) : resolve(m.result)))
      socket.send(JSON.stringify({ id: n, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
    return r.result.value
  }
  await send("Page.navigate", { url: "http://127.0.0.1:3199/export-check" })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready === true")) break
    await pause(100)
  }
  assert(await evaluate("window.ready === true"))
  const click = async (label) => {
    assert(
      await evaluate(
        `(()=>{const scope=[...document.querySelectorAll('[role=dialog]')].at(-1)??document;const element=[...scope.querySelectorAll('button,a')].find(e=>e.getClientRects().length&&(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')?.split(' — ').includes(${JSON.stringify(label)})));element?.click();return !!element})()`
      ),
      `Missing visible action: ${label}`
    )
    await pause(120)
  }
  const waitText = async (text) => {
    for (let i = 0; i < 100; i++) {
      if (
        await evaluate(
          `document.body.textContent.includes(${JSON.stringify(text)})`
        )
      )
        return
      await pause(100)
    }
    throw new Error(
      `Missing portal text: ${text}. Page: ${await evaluate("document.body.textContent")}`
    )
  }

  const viewport = (width, height = 900) =>
    send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 768,
    })
  const waitFor = async (expression, message) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(expression)) return
      await pause(100)
    }
    assert.fail(message)
  }
  const screenshot = async (name) => {
    await pause(250)
    const shot = await send("Page.captureScreenshot", { format: "png" })
    await writeFile(
      join(tmpdir(), `spas-student-${name}.png`),
      Buffer.from(shot.data, "base64")
    )
  }
  await viewport(390)
  await waitText("Current Performance")
  assert(
    await evaluate("document.body.textContent.includes('55%')"),
    "Completed classes contaminated current progress"
  )
  assert(
    !(await evaluate("document.body.textContent.includes('Historical Class')"))
  )
  assert(await evaluate("document.body.textContent.includes('Past Due Date')"))
  assert(
    !(await evaluate(
      "document.body.textContent.includes('Each subject requires')"
    )),
    "Attendance explanation still clutters the overview"
  )
  await click("About current attendance")
  await waitText("Each subject requires 75% attendance.")
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  })
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  })
  await waitFor(
    `!document.querySelector('[data-slot="tooltip-content"]')`,
    "Attendance help did not close"
  )
  assert(
    await evaluate(
      `(()=>{const links=[...document.querySelectorAll('nav[aria-label="Primary mobile navigation"] button')];return links.length===5&&links.every(e=>e.getBoundingClientRect().height>=44)})()`
    ),
    "Student mobile shortcuts are missing or too small"
  )
  await screenshot("home-mobile")
  await click("Academic Record")
  await waitText("REG-001")
  assert(await evaluate(`window.portalLocation().includes('section=record')`))
  await click("Overview")
  await click("Tree project · CSC201")
  await waitText("Complete your tree diagrams.")
  await evaluate("window.portalBack()")
  await waitFor(
    `!document.querySelector('[role="dialog"]')`,
    "Back did not close assignment details"
  )
  await click("Assignments")
  await waitText("Ongoing Assignments")
  await click("View Assignment Details")
  await waitText("Complete your tree diagrams.")
  await click("Close")
  await click("My Subjects")
  await waitText("Historical Class")
  await click("View Marks and Details")
  await waitText("Zero score exam")
  await waitText("0.00 / 10")
  await waitText("Not Recorded")
  assert(
    !(await evaluate(`window.requests.some(url=>url.endsWith('/attendance'))`)),
    "Attendance history loaded before its section was opened"
  )
  assert(
    await evaluate(
      `[...document.querySelectorAll('[role="dialog"] table')].every(e=>e.getClientRects().length===0)`
    ),
    "Phone marks still require horizontal table scrolling"
  )
  await screenshot("marks-mobile")
  await click("Assignments")
  await waitText("Finish your own diagrams")
  await click("View Assignment Details")
  await waitText("Complete your tree diagrams.")
  assert(
    await evaluate(`document.querySelectorAll('[role="dialog"]').length===1`),
    "Task instructions stacked multiple dialogs"
  )
  await evaluate("window.portalBack()")
  await waitText("Finish your own diagrams")
  await click("Details")
  await waitText("Class Schedule")
  await waitText("Monday")
  await waitText("Good progress")
  await click("Attendance")
  await waitText("Unmarked")
  await click("Next")
  await waitText("11–12 of 12 classes")
  await screenshot("attendance-mobile")
  await evaluate(
    `document.querySelector('[aria-label="My Subject Details"]').scrollTop=10000`
  )
  assert(
    await evaluate(
      `(()=>{const nav=document.querySelector('nav[aria-label="Subject record sections"]').getBoundingClientRect();return nav.top>=0&&nav.bottom<innerHeight})()`
    ),
    "Subject sections disappear while history scrolls"
  )
  await click("Close")
  // Every section and modal must remain readable with long curriculum names.
  for (const theme of ["light", "dark"]) {
    await evaluate(
      `localStorage.setItem('theme',${JSON.stringify(theme)});window.longNames=true`
    )
    for (const width of [320, 390, 640, 768, 820, 1280]) {
      await viewport(width)
      for (const section of ["overview", "subjects", "assignments", "record"]) {
        await evaluate(`window.mount('/student?section=${section}')`)
        await waitText(
          {
            overview: "Current Performance",
            subjects: "Current Subjects",
            assignments: "Ongoing Assignments",
            record: "REG-001",
          }[section]
        )
        assert(
          await evaluate(
            `!document.querySelector('[aria-label="My Student Identity"]')`
          ),
          "Repeated student identity card is still present"
        )
        assert(
          await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),
          `${theme} ${width}px ${section}: portal overflow`
        )
      }
      await evaluate(`window.mount('/student?section=subjects&subject=41')`)
      await waitText("Zero score exam")
      await click("Attendance")
      await waitText("Unmarked")
      assert(
        await evaluate(
          `(()=>{const dialog=document.querySelector('[role="dialog"]').getBoundingClientRect();const body=document.querySelector('[aria-label="My Subject Details"]');return dialog.left>=-1&&dialog.right<=innerWidth+1&&dialog.height<=innerHeight&&body.clientHeight>0&&document.documentElement.scrollWidth<=innerWidth+1})()`
        ),
        `${theme} ${width}px: subject modal overflow or unusable scroll area`
      )
      if (width === 390 || width === 820)
        await screenshot(`attendance-${theme}-${width}`)
      await click("Close")
    }
  }
  await evaluate(
    "window.longNames=false;localStorage.setItem('theme','light');window.mount()"
  )
  await viewport(390)
  await waitText("Current Performance")
  await click("Academic Calendar")
  await waitText("वैशाख")
  assert(
    await evaluate(
      `document.querySelector('nav[aria-label="Primary mobile navigation"] [aria-label$="Academic Calendar"]').getAttribute('aria-current')==='page'`
    )
  )
  // A STUDENT role always wins over accidental cached staff flags.
  await evaluate("window.grantStaffFlags()")
  await pause(200)
  assert(
    !(await evaluate(
      `[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Theme')`
    )),
    "Student saw calendar administration"
  )
  await evaluate(
    `document.querySelector('[data-slot="sidebar-trigger"]').click()`
  )
  await waitFor(
    `!!document.querySelector('[data-slot="sidebar"][data-mobile="true"]')`,
    "Student account menu did not open"
  )
  assert(
    await evaluate(
      `(()=>{const links=[...document.querySelectorAll('[data-slot="sidebar"][data-mobile="true"] a[href]')];return links.length>0&&links.every(link=>['/student','/academics/calendar'].includes(link.getAttribute('href')))})()`
    ),
    "Student drawer exposed staff navigation"
  )
  await evaluate(
    `document.querySelector('[data-slot="sidebar"][data-mobile="true"] a[href="/student"]').click()`
  )
  await waitText("Current Performance")
  await evaluate("window.portalNavigate('/people/students')")
  await waitText("Current Performance")
  assert(
    !(await evaluate(`!!document.querySelector('[data-staff-content]')`)),
    "Student mounted a staff page"
  )
  assert(
    await evaluate(
      `window.requests.every(url=>url.includes('/student-portal/'))`
    ),
    "Portal requested a staff API"
  )
  await evaluate("window.empty=true;window.mount()")
  await waitText("No current subjects")
  await click("Academic Record")
  await waitText("REG-001")
  await waitText("No semester progression recorded")
  await evaluate("window.empty=false;window.mount('/student?section=record')")
  await waitText("REG-001")
  await evaluate("window.denied=true;window.refetchPortal()")
  await waitText("Portal access revoked")
  assert(
    !(await evaluate("document.body.textContent.includes('REG-001')")),
    "Revoked portal showed cached personal records"
  )
  await evaluate("window.denied=false")
  await click("Try Again")
  await waitText("REG-001")
  // Switching accounts clears the first student's record before the second read resolves.
  await evaluate("window.holdOverview=true;window.switchStudent(2)")
  await waitFor(
    `typeof window.releaseOverview==='function'`,
    "Second student's request did not start"
  )
  assert(
    !(await evaluate("document.body.textContent.includes('REG-001')")),
    "Account switch retained the previous student's record"
  )
  await evaluate("window.holdOverview=false;window.releaseOverview()")
  await waitText("REG-002")
  assert(
    !(await evaluate("document.body.textContent.includes('REG-001')")),
    "Second student saw the first student's identifiers"
  )
  assert.equal(await evaluate("window.logoutCache()"), 0)
  console.log(
    "Passed: five mobile shortcuts, URL/back navigation, direct task instructions, current/history separation, marks/feedback/schedule, lazy personal attendance and pagination, 320–1280px light/dark layouts with long names, student-only routes/APIs despite staff flags, empty/revoked/retry states, account isolation and logout cache clearing. All HTTP responses were local fixtures."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
