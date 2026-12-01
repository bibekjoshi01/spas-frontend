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
  server: { host: "127.0.0.1", port: 3198, strictPort: true },
  plugins: [
    {
      name: "export-check",
      configureServer(server) {
        server.middlewares.use("/export-check", (_req, res) => {
          res.setHeader("Content-Type", "text/html")
          res.end(
            `<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><link rel="stylesheet" href="/src/index.css"></head><body><script type="module">import RefreshRuntime from "/@react-refresh"; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module">import '/scripts/qa/responsive-harness.jsx';</script></body></html>`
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
    "--remote-debugging-port=9238",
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
      targets = await (await fetch("http://127.0.0.1:9238/json")).json()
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
  await send("Page.navigate", { url: "http://127.0.0.1:3198/export-check" })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready === true")) break
    await pause(100)
  }
  assert(await evaluate("window.ready === true"))
  const paths = [
    "/login",
    "/404",
    "/student",
    "/dashboard",
    "/academics/departments",
    "/academics/programs",
    "/academics/batches",
    "/academics/subjects",
    "/academics/allocations",
    "/people/accounts",
    "/people/students",
    "/classes",
    "/classes/1",
    "/attendance/1/2026-09-04",
    "/attendance?class=1",
    "/roster?class=1",
    "/assessments?class=1",
    "/assignments?class=1",
    "/class-performance?class=1",
    "/reports/attendance",
    "/reports/batch-performance",
    "/attention",
    "/audit",
    "/settings/performance",
    "/academics/calendar",
    "/qa-controls",
  ]
  const failures = []
  for (const width of process.env.QA_INTERACTIONS_ONLY
    ? []
    : [320, 390, 768, 1280]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: width < 768,
    })
    for (const path of paths) {
      await evaluate(`window.mountResponsive(${JSON.stringify(path)})`)
      await pause(450)
      const result = await evaluate(
        `({renderError:!!document.querySelector("[data-qa-error]"),width:document.documentElement.scrollWidth,text:document.body.innerText.slice(-250),bad:[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+1&&!e.closest('[data-slot="table-container"],nav')}).slice(0,6).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right}))})`
      )
      if (result.width > width + 1 || !result.text || result.renderError)
        failures.push({ viewport: width, path, ...result })
    }
  }
  assert.deepEqual(failures, [], JSON.stringify(failures, null, 2))
  if (!process.env.QA_INTERACTIONS_ONLY)
    console.log(
      `Passed: ${paths.length} pages at 320, 390, 768, and 1280px without page overflow.`
    )
  const click = async (text) => {
    assert(
      await evaluate(
        `Boolean([...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}))`
      ),
      `Missing button: ${text}`
    )
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`
    )
    await pause(250)
  }
  const screenshot = async (name) => {
    const shot = await send("Page.captureScreenshot", { format: "png" })
    await writeFile(
      join(tmpdir(), `spas-ui-${name}.png`),
      Buffer.from(shot.data, "base64")
    )
  }
  const viewport = async (width, height = 844) =>
    send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 768,
    })
  // Desktop workspace navigation must not toggle the sidebar. Collapsed
  // labels must be removed from painting, including during rapid toggles.
  const sidebarState = () =>
    evaluate(
      `document.querySelector('[data-slot="sidebar"][data-state]')?.dataset.state`
    )
  for (const theme of ["light", "dark"]) {
    await evaluate(`localStorage.setItem('theme', ${JSON.stringify(theme)})`)
    for (const width of [768, 805, 1280]) {
      await viewport(width)
      await evaluate(`window.mountResponsive('/classes/1')`)
      await pause(450)
      assert.equal(
        await evaluate(`document.documentElement.classList.contains('dark')`),
        theme === "dark",
        "Sidebar fixture used the wrong theme"
      )
      if ((await sidebarState()) !== "expanded") {
        await evaluate(
          `document.querySelector('[data-slot="sidebar-trigger"]').click()`
        )
        await pause(250)
      }
      for (const tab of ["Roster", "Overview"]) {
        await evaluate(
          `[...document.querySelectorAll('nav[aria-label="Class sections"] a')].find(a=>a.textContent.trim()===${JSON.stringify(tab)}).click()`
        )
        await pause(350)
        assert.equal(
          await sidebarState(),
          "expanded",
          `${theme} ${width}px: ${tab} collapsed the desktop sidebar`
        )
      }
      for (let i = 0; i < 6; i++) {
        await evaluate(
          `document.querySelector('[data-slot="sidebar-trigger"]').click()`
        )
        await pause(40)
        assert(
          await evaluate(
            `(()=>{const inner=document.querySelector('[data-slot="sidebar-inner"]');const side=document.querySelector('[data-slot="sidebar-container"]').getBoundingClientRect();const main=document.querySelector('[data-slot="sidebar-inset"]').getBoundingClientRect();return getComputedStyle(inner).overflowX==='hidden'&&Math.abs(side.right-main.left)<2})()`
          ),
          `${theme} ${width}px: sidebar painting or layout escaped its boundary`
        )
      }
      await pause(250)
      if ((await sidebarState()) !== "collapsed") {
        await evaluate(
          `document.querySelector('[data-slot="sidebar-trigger"]').click()`
        )
        await pause(250)
      }
      assert(
        await evaluate(
          `(()=>{const labels=[...document.querySelectorAll('[data-slot="sidebar-content"] [data-sidebar="menu-button"] > span:last-child')];return labels.length>0&&labels.every(e=>getComputedStyle(e).display==='none')&&[...document.querySelectorAll('[data-slot="sidebar-content"] a')].every(a=>a.getAttribute('aria-label'))})()`
        ),
        `${theme} ${width}px: collapsed navigation labels remained painted or unnamed`
      )
    }
  }
  await screenshot("sidebar-collapsed-dark")
  await evaluate(`localStorage.setItem('theme', 'light')`)
  await viewport(390)
  await evaluate(`window.mountResponsive('/classes/1')`)
  await pause(350)
  await evaluate(
    `document.querySelector('[data-slot="sidebar-trigger"]').click()`
  )
  await pause(250)
  assert(
    await evaluate(
      `!!document.querySelector('[data-slot="sidebar"][data-mobile="true"]')`
    ),
    "Mobile sidebar did not open"
  )
  await evaluate(
    `document.querySelector('[data-slot="sidebar"][data-mobile="true"] a[href="/classes"]').click()`
  )
  await pause(350)
  assert(
    await evaluate(
      `!document.querySelector('[data-slot="sidebar"][data-mobile="true"]')`
    ),
    "Mobile sidebar did not close after navigation"
  )
  console.log(
    "Passed: Overview/Roster preserve the desktop sidebar, rapid toggles clip navigation labels at 768/805/1280px in both themes, and mobile navigation closes the drawer."
  )

  const openDepartmentArchive = async (mode) => {
    await evaluate(
      `window.fixtureMode=${JSON.stringify(mode)};window.departmentArchived=false;window.mountResponsive('/academics/departments')`
    )
    await pause(450)
    await evaluate(
      `document.querySelector('button[aria-label^="Archive "]').click()`
    )
    await pause(250)
  }
  const hasArchiveAction = () =>
    evaluate(
      `[...document.querySelectorAll('[role="dialog"] button')].some(button=>button.textContent.trim()==='Archive')`
    )
  const closeBlockedDialog = async () => {
    assert(
      await evaluate(
        `!document.querySelector('[role="dialog"] [data-slot="dialog-footer"]')&&document.querySelectorAll('[role="dialog"] [data-slot="dialog-close"]').length===1`
      ),
      "Blocked archive dialog should have only its top-right close icon"
    )
    await evaluate(
      `document.querySelector('[role="dialog"] [data-slot="dialog-close"]').click()`
    )
    await pause(250)
    assert(await evaluate(`!document.querySelector('[role="dialog"]')`))
  }
  for (const [width, mode, phrase] of [
    [390, "populated", "12 programs still belong"],
    [1280, "department-single-program", "1 program still belongs"],
  ]) {
    await viewport(width)
    const before = await evaluate(
      `window.requests.filter(request=>request.method==='delete').length`
    )
    await openDepartmentArchive(mode)
    assert(
      await evaluate(
        `document.querySelector('[role="dialog"]').textContent.includes("You can't delete this department")&&document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(phrase)})`
      ),
      "Department dependencies were not explained before archiving"
    )
    assert.equal(await hasArchiveAction(), false)
    assert.equal(
      await evaluate(
        `window.requests.filter(request=>request.method==='delete').length`
      ),
      before,
      "Opening the blocked dialog attempted to archive the department"
    )
    await closeBlockedDialog()
  }
  await openDepartmentArchive("department-blocked-on-delete")
  assert(await hasArchiveAction(), "An empty department cannot be archived")
  await click("Archive")
  assert.equal(await hasArchiveAction(), false)
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]').textContent.includes('1 program still depends on this department')&&!document.querySelector('[role="dialog"]').textContent.includes('Something went wrong')`
    ),
    "A server dependency refusal did not replace the archive action with its explanation"
  )
  await closeBlockedDialog()
  await openDepartmentArchive("department-delete-error")
  await click("Archive")
  assert(
    await hasArchiveAction(),
    "A temporary server error removed the retry action"
  )
  await click("Cancel")
  await openDepartmentArchive("department-unblocked")
  await click("Archive")
  assert(
    await evaluate(
      `!document.querySelector('[role="dialog"]')&&window.departmentArchived`
    ),
    "An empty department was not archived successfully"
  )
  await evaluate(
    `window.fixtureMode='populated';window.departmentArchived=false`
  )
  console.log(
    "Passed: departments with programs explain the blocker without an Archive action, server dependency refusals hide Archive, temporary errors allow retry, and empty departments can be archived."
  )

  const openProgramArchive = async (mode) => {
    await evaluate(
      `window.fixtureMode=${JSON.stringify(mode)};window.programArchived=false;window.mountResponsive('/academics/programs')`
    )
    await pause(450)
    await evaluate(
      `document.querySelector('button[aria-label^="Archive "]').click()`
    )
    await pause(250)
  }
  for (const [width, mode, phrase] of [
    [390, "program-subjects", "2 subjects still belong"],
    [1280, "program-batches", "1 batch still belongs"],
    [1280, "populated", "2 subjects and 1 batch still belong"],
  ]) {
    await viewport(width)
    const before = await evaluate(
      `window.requests.filter(request=>request.method==='delete').length`
    )
    await openProgramArchive(mode)
    assert(
      await evaluate(
        `document.querySelector('[role="dialog"]').textContent.includes("You can't delete this program")&&document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(phrase)})`
      ),
      "Program dependencies were not explained before archiving"
    )
    assert.equal(await hasArchiveAction(), false)
    assert.equal(
      await evaluate(
        `window.requests.filter(request=>request.method==='delete').length`
      ),
      before,
      "Opening the blocked dialog attempted to archive the program"
    )
    await closeBlockedDialog()
  }
  await openProgramArchive("program-blocked-on-delete")
  assert(await hasArchiveAction(), "An empty program cannot be archived")
  await click("Archive")
  assert.equal(await hasArchiveAction(), false)
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]').textContent.includes('2 subjects and 1 batch still depend on this program')&&!document.querySelector('[role="dialog"]').textContent.includes('Something went wrong')`
    ),
    "A server dependency refusal did not hide the program Archive action"
  )
  await closeBlockedDialog()
  await openProgramArchive("program-delete-error")
  await click("Archive")
  assert(
    await hasArchiveAction(),
    "A temporary error removed the program retry action"
  )
  await click("Cancel")
  await openProgramArchive("program-empty")
  await click("Archive")
  assert(
    await evaluate(
      `!document.querySelector('[role="dialog"]')&&window.programArchived`
    ),
    "An empty program was not archived successfully"
  )
  await evaluate(`window.fixtureMode='populated';window.programArchived=false`)
  console.log(
    "Passed: program subject and batch dependencies hide Archive before any delete, server refusals explain blockers, temporary errors allow retry, and empty programs can be archived."
  )

  for (const resource of ["batch", "subject"]) {
    const path =
      resource === "batch" ? "/academics/batches" : "/academics/subjects"
    const openArchive = async (mode) => {
      await evaluate(
        `window.fixtureMode=${JSON.stringify(mode)};window[${JSON.stringify(`${resource}Archived`)}]=false;window.mountResponsive(${JSON.stringify(path)})`
      )
      await pause(450)
      await evaluate(
        `document.querySelector('button[aria-label^="Archive "]').click()`
      )
      await pause(250)
    }
    const cases =
      resource === "batch"
        ? [
            [390, "batch-students", "2 students still belong"],
            [1280, "batch-semesters", "1 semester still belongs"],
            [1280, "populated", "60 students and 1 semester still belong"],
          ]
        : [
            [390, "subject-classes", "2 classes still depend"],
            [1280, "populated", "1 class still depends"],
          ]
    for (const [width, mode, phrase] of cases) {
      await viewport(width)
      const before = await evaluate(
        `window.requests.filter(request=>request.method==='delete').length`
      )
      await openArchive(mode)
      assert(
        await evaluate(
          `document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(`You can't delete this ${resource}`)})&&document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(phrase)})`
        ),
        `${resource}: dependencies were not explained before archiving`
      )
      assert.equal(await hasArchiveAction(), false)
      assert.equal(
        await evaluate(
          `window.requests.filter(request=>request.method==='delete').length`
        ),
        before,
        `${resource}: opening a blocked dialog sent a delete request`
      )
      await screenshot(`${resource}-archive-blocked-${width}`)
      await closeBlockedDialog()
    }
    await openArchive(`${resource}-blocked-on-delete`)
    assert(
      await hasArchiveAction(),
      `${resource}: an empty record has no archive action`
    )
    await click("Archive")
    assert.equal(await hasArchiveAction(), false)
    assert(
      await evaluate(
        `document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(`You can't delete this ${resource}`)})&&document.querySelector('[role="dialog"]').textContent.includes('still depend')&&!document.querySelector('[role="dialog"]').textContent.includes('Something went wrong')`
      ),
      `${resource}: a server dependency refusal did not explain the blocker`
    )
    await closeBlockedDialog()
    await openArchive(`${resource}-delete-error`)
    await click("Archive")
    assert(
      await hasArchiveAction(),
      `${resource}: a temporary error removed retry`
    )
    await click("Cancel")
    await openArchive(`${resource}-empty`)
    await click("Archive")
    assert(
      await evaluate(
        `!document.querySelector('[role="dialog"]')&&window[${JSON.stringify(`${resource}Archived`)}]`
      ),
      `${resource}: an empty record was not archived successfully`
    )
    await evaluate(
      `window.fixtureMode='populated';window[${JSON.stringify(`${resource}Archived`)}]=false`
    )
  }
  console.log(
    "Passed: batch students/semesters and subject classes block Archive before any delete; server dependency errors show explanations, temporary errors allow retry, and dependency-free records remain archivable."
  )

  for (const width of [390, 700, 805, 1280, 1920]) {
    await viewport(width)
    for (const [path, label] of [
      ["/reports/batch-performance", "Export"],
      ["/reports/attendance", "Export"],
      ["/academics/subjects", "Import"],
    ]) {
      await evaluate(`window.mountResponsive(${JSON.stringify(path)})`)
      await pause(450)
      const alignment = await evaluate(
        `(()=>{const action=[...document.querySelectorAll('header button')].find(button=>button.textContent.trim()===${JSON.stringify(label)});const content=document.querySelector('[data-slot="sidebar-inset"] > main > div');if(!action||!content)return null;const style=getComputedStyle(content);return {actionRight:action.getBoundingClientRect().right,contentRight:content.getBoundingClientRect().right-parseFloat(style.paddingRight)}})()`
      )
      assert(
        alignment &&
          Math.abs(alignment.actionRight - alignment.contentRight) < 1,
        `${width}px ${path}: header action does not align with page content: ${JSON.stringify(alignment)}`
      )
      if (width === 1920)
        await screenshot(`header-alignment-${path.split("/").at(-1)}`)
    }
  }
  console.log(
    "Passed: report Export and subject Import buttons align with the page content at 390/700/805/1280/1920px; blocked archive dialogs close using only the top-right icon."
  )

  const openEnrollmentDialog = async (mode) => {
    await evaluate(
      `window.fixtureMode=${JSON.stringify(mode)};window.mountResponsive('/academics/allocations')`
    )
    await pause(450)
    await evaluate(
      `document.querySelector('button[aria-label="Actions for CSIT-401"]').click()`
    )
    await pause(200)
    await evaluate(
      `[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent.includes('Add Students')).click()`
    )
    await pause(350)
  }
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1280, 800],
  ]) {
    await viewport(width, height)
    await openEnrollmentDialog("enrol-many")
    assert(
      await evaluate(
        `(()=>{const d=document.querySelector('[role="dialog"]');const body=d.querySelector('[data-slot="form-dialog-body"]');const footer=d.querySelector('[data-slot="dialog-footer"]').getBoundingClientRect();const r=d.getBoundingClientRect();const locked=[...d.querySelectorAll('[role="checkbox"][disabled]')];return body&&body.scrollHeight>body.clientHeight&&r.top>=0&&r.bottom<=innerHeight&&d.scrollHeight<=d.clientHeight+1&&footer.bottom<=r.bottom&&d.scrollWidth<=d.clientWidth+1&&locked.length===2&&locked.every(checkbox=>checkbox.getAttribute('aria-checked')==='true')})()`
      ),
      `${width}x${height}: enrollment content overflows the dialog or hides its actions`
    )
    await evaluate(
      `document.querySelector('[data-slot="form-dialog-body"]').scrollTop=999999`
    )
    await pause(150)
    const bottom = await evaluate(
      `(()=>{const d=document.querySelector('[role="dialog"]');const body=d.querySelector('[data-slot="form-dialog-body"]');const last=body.querySelector('li:last-child').getBoundingClientRect();const r=body.getBoundingClientRect();const footer=d.querySelector('[data-slot="dialog-footer"]').getBoundingClientRect();return {gap:r.bottom-last.bottom,lastVisible:last.top<r.bottom&&last.bottom<=r.bottom+1,bodyBottom:r.bottom,footerTop:footer.top,scrollRemaining:body.scrollHeight-body.clientHeight-body.scrollTop}})()`
    )
    assert(
      bottom.lastVisible &&
        bottom.gap >= -1 &&
        bottom.gap < 20 &&
        bottom.scrollRemaining < 2 &&
        bottom.footerTop >= bottom.bodyBottom,
      `${width}x${height}: scrolling ended in blank space or hid the last student: ${JSON.stringify(bottom)}`
    )
    await screenshot(`enrollment-bottom-${width}`)
    await click("Select 78 not enrolled")
    assert(
      await evaluate(
        `document.querySelector('[role="dialog"] button[type="submit"]').textContent.trim()==='Register 78'`
      )
    )
    await click("Clear new selections")
    assert(
      await evaluate(
        `document.querySelectorAll('[role="dialog"] [role="checkbox"][aria-checked="true"]').length===2`
      ),
      "Clearing selections changed existing enrollments"
    )
    if (width === 1280) {
      await click("Select 78 not enrolled")
      await click("Register 78")
      assert(
        await evaluate(
          `!document.querySelector('[role="dialog"]')&&window.enrollmentWrites.length===1&&window.enrollmentWrites[0].students.length===78&&!window.enrollmentWrites[0].students.some(id=>id===1||id===2)`
        ),
        "Registering students included existing class members or failed to close"
      )
    } else await click("Cancel")
  }
  for (const [mode, phrase] of [
    ["enrol-empty", "No students in this batch"],
    ["enrol-error", "Could not load the batch students."],
  ]) {
    await viewport(390)
    await openEnrollmentDialog(mode)
    assert(
      await evaluate(
        `document.querySelector('[role="dialog"]').textContent.includes(${JSON.stringify(phrase)})&&document.querySelector('[role="dialog"] button[type="submit"]').disabled`
      )
    )
    await click("Cancel")
  }
  await evaluate(`window.fixtureMode='populated'`)
  console.log(
    "Passed: Add Students has one bounded scroll area with no blank tail at mobile, landscape, and desktop sizes; actions stay visible, locked enrollments stay checked, and registering excludes existing members."
  )

  await viewport(390)
  await evaluate(`window.mountResponsive('/academics/departments')`)
  await pause(450)
  await screenshot("departments-mobile")
  assert(
    await evaluate(
      `!!document.querySelector('[data-slot="table-container"][tabindex="0"]')`
    )
  )
  await evaluate(
    `document.querySelector('[data-slot="table-container"]').focus()`
  )
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
  })
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
  })
  await pause(200)
  assert(
    await evaluate(
      `document.querySelector('[data-slot="table-container"]').scrollLeft>0`
    ),
    "Table cannot be scrolled by keyboard"
  )
  await evaluate(`document.querySelector('[aria-label="Next page"]').click()`)
  await pause(300)
  assert(
    await evaluate(
      `window.requests.filter(r=>r.url.endsWith('/departments')).at(-1).params.offset===10`
    )
  )
  await evaluate(
    `const input=document.querySelector('input[aria-label="Search departments"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Computer');input.dispatchEvent(new Event('input',{bubbles:true}))`
  )
  await pause(300)
  assert(
    await evaluate(
      `window.requests.filter(r=>r.url.endsWith('/departments')).at(-1).params.offset===0`
    ),
    "Search did not reset pagination"
  )
  await evaluate(
    `document.querySelector('[aria-label="Filter by status"]').click()`
  )
  await pause(200)
  await evaluate(`document.querySelector('[role="option"]').click()`)
  await pause(200)
  await click("Clear filters")
  assert(
    await evaluate(
      `!window.requests.filter(r=>r.url.endsWith('/departments')).at(-1).params.is_active`
    )
  )
  await viewport(320, 568)
  await evaluate(`window.mountResponsive('/qa-controls')`)
  await pause(350)
  await evaluate(`document.querySelector('[aria-label="Subject"]').click()`)
  await pause(300)
  assert(
    await evaluate(
      `(()=>{const r=document.querySelector('[data-slot="select-content"]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()`
    ),
    "Select menu escapes viewport"
  )
  await screenshot("select-mobile")
  await evaluate(`document.querySelector('[role="option"]').click()`)
  await pause(200)
  assert(
    await evaluate(`document.documentElement.scrollWidth<=innerWidth`),
    "Long selected text overflows page"
  )
  await evaluate(`document.querySelector('[aria-label="Program"]').click()`)
  await pause(250)
  assert(
    await evaluate(`document.activeElement.tagName==='INPUT'`),
    "Combobox search is not focused"
  )
  await evaluate(
    `const comboInput=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(comboInput,'39 ');comboInput.dispatchEvent(new Event('input',{bubbles:true}))`
  )
  await pause(200)
  assert.equal(
    await evaluate(`document.querySelectorAll('[role="option"]').length`),
    1
  )
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
  })
  await pause(250)
  assert(
    await evaluate(
      `document.querySelector('[aria-label="Program"]').textContent.includes('39 ')`
    )
  )
  await click("Open long form")
  assert(
    await evaluate(
      `(()=>{const d=document.querySelector('[role="dialog"]');const r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth+1&&d.scrollHeight>d.clientHeight})()`
    ),
    "Long form cannot scroll within viewport"
  )
  await screenshot("form-mobile")
  await evaluate(`document.querySelector('[role="dialog"]').scrollTop=99999`)
  await pause(200)
  assert(
    await evaluate(
      `(()=>{const r=document.querySelector('button[type="submit"]').getBoundingClientRect();return r.top>0&&r.bottom<=innerHeight})()`
    ),
    "Form submit is unreachable"
  )
  await click("Cancel")
  await viewport(390, 320)
  await evaluate(`document.querySelector('[aria-label="Program"]').click()`)
  await pause(250)
  assert(
    await evaluate(
      `(()=>{const list=document.querySelector('[role="listbox"]');const r=list.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&list.scrollHeight>list.clientHeight})()`
    ),
    "Combobox list is clipped on short viewport"
  )
  await evaluate(`document.querySelector('[role="listbox"]').scrollTop=99999`)
  await pause(150)
  assert(
    await evaluate(
      `(()=>{const r=[...document.querySelectorAll('[role="option"]')].at(-1).getBoundingClientRect();return r.bottom<=innerHeight})()`
    ),
    "Last option is unreachable"
  )
  await viewport(390)
  for (const path of ["/classes", "/attendance?class=1", "/student"]) {
    await evaluate(`window.mountResponsive(${JSON.stringify(path)})`)
    await pause(350)
    await screenshot(path.split("?")[0].slice(1))
  }
  for (const mode of ["empty", "error"]) {
    await evaluate(
      `window.fixtureMode=${JSON.stringify(mode)};window.mountResponsive('/academics/departments')`
    )
    await pause(350)
    assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`))
    assert(
      await evaluate(
        `document.body.textContent.includes(${JSON.stringify(mode === "empty" ? "No departments" : "Try again")})`
      )
    )
  }
  console.log(
    "Passed: keyboard table scrolling, pagination reset on search, clear filters, long select labels, searchable dropdown keyboard selection, short viewport scrolling, long forms, empty/error states."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
