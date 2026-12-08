/* global process, Buffer */
import { createServer } from "vite"
import { fileURLToPath } from "node:url"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawn } from "node:child_process"
import { mkdtemp } from "node:fs/promises"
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
            `<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><link rel="stylesheet" href="/src/index.css"></head><body><script type="module">import RefreshRuntime from "/@react-refresh"; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module">import '/scripts/qa/session-harness.jsx';</script></body></html>`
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
  await evaluate(`window.hold=true;window.mount()`)
  for (let i = 0; i < 100; i++) {
    if (await evaluate("Boolean(window.release)")) break
    await pause(100)
  }
  assert.equal(
    await evaluate("window.workspaceMounts"),
    0,
    "Stale persisted profile mounted protected UI"
  )
  assert(
    await evaluate(
      `document.body.textContent.includes('Checking your session and workspace access.')`
    )
  )
  await evaluate("window.release()")
  await pause(700)
  assert.equal(await evaluate("window.workspaceMounts"), 1)
  assert(
    await evaluate(`window.requests.some(url=>url.endsWith('/token/refresh'))`)
  )
  assert(
    await evaluate("window.loginFailure()"),
    "Invalid login cleared another valid session"
  )
  await evaluate(
    `window.profileOverrides={isSuperuser:true};window.mount('/students')`
  )
  await pause(700)
  await evaluate(
    `Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Import').click()`
  )
  await pause(200)
  await evaluate(
    `window.importDialog=document.querySelector('[role="dialog"]');window.importOverlay=document.querySelector('[data-slot="dialog-overlay"]');void 0`
  )
  await evaluate(
    `document.querySelector('[aria-label="Batch to import into"]').click()`
  )
  await pause(200)
  await evaluate(`document.querySelector('[role="option"]').click()`)
  await pause(200)
  assert(
    await evaluate(
      `window.importDialog===document.querySelector('[role="dialog"]') && window.importOverlay===document.querySelector('[data-slot="dialog-overlay"]')`
    ),
    "Choosing a batch recreated the import modal"
  )
  await evaluate(
    `window.release=null;window.hold=true;window.holdPreview=true;window.dispatchEvent(new Event('focus'));window.chooseCsv()`
  )
  for (let i = 0; i < 100; i++) {
    if (await evaluate("Boolean(window.release && window.releasePreview)"))
      break
    await pause(50)
  }
  assert(await evaluate("Boolean(window.release && window.releasePreview)"))
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]')?.textContent.includes('Checking every row')`
    ),
    "Returning from the file picker unmounted the import dialog"
  )
  await evaluate(
    "window.release();window.holdPreview=false;window.releasePreview()"
  )
  await pause(700)
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]')?.textContent.includes('Ramesh Thapa')`
    )
  )
  assert.deepEqual(await evaluate("window.importRequests"), [
    { commit: false, batch: "1", file: "students.csv" },
  ])
  await evaluate(
    `window.networkFailure=true;window.dispatchEvent(new Event('focus'))`
  )
  await pause(500)
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]')?.textContent.includes('students.csv')`
    ),
    "A transient focus check discarded the CSV preview"
  )
  await evaluate(
    `window.networkFailure=false;window.importError=true;window.chooseCsv('invalid.csv')`
  )
  await pause(500)
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]')?.textContent.includes('missing required columns: roll_number')`
    )
  )
  assert(
    await evaluate(
      `Array.from(document.querySelectorAll('[role="dialog"] button')).find(b=>b.textContent==='Import').disabled`
    )
  )
  await evaluate(`window.importError=false;window.chooseCsv('corrected.csv')`)
  await pause(500)
  await evaluate(
    `Array.from(document.querySelectorAll('[role="dialog"] button')).find(b=>b.textContent==='Import 1 student').click()`
  )
  await pause(500)
  assert.equal(await evaluate("document.querySelector('[role=dialog]')"), null)
  assert.equal(
    await evaluate("window.importRequests.filter(r=>r.commit).length"),
    1
  )
  await evaluate(
    `window.profileOverrides={isSuperuser:false,permissions:[]};window.dispatchEvent(new Event('focus'))`
  )
  await pause(500)
  assert(
    await evaluate(`document.body.textContent.includes('ACCESS DENIED')`),
    "Focus checks failed to apply revoked permissions"
  )
  await evaluate(`window.profileOverrides={};window.mount()`)
  await pause(500)
  await evaluate(
    `window.meForbidden=true;window.dispatchEvent(new Event('focus'))`
  )
  await pause(500)
  assert(
    await evaluate(`document.body.textContent.includes('LOGIN')`),
    "A rejected background session check left protected UI mounted"
  )
  await evaluate(`window.meForbidden=false`)
  console.log(
    "Passed: CSV preview and upload survive file-picker focus and transient checks; errors stay in the dialog; corrected CSV commits explicitly; revoked access is enforced."
  )
  await evaluate(`window.networkFailure=true;window.mount()`)
  await pause(700)
  assert(
    await evaluate(
      `document.body.textContent.includes('Could not check your session')`
    )
  )
  assert(await evaluate(`document.cookie.includes('refresh=test-refresh')`))
  await evaluate(
    `window.networkFailure=false;Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Try Again').click()`
  )
  await pause(700)
  assert(
    await evaluate(`document.body.textContent.includes('PRIVATE WORKSPACE')`)
  )
  await evaluate(`window.mount('/admin')`)
  await pause(700)
  assert(await evaluate(`document.body.textContent.includes('ACCESS DENIED')`))
  assert.equal(
    await evaluate("window.workspaceMounts"),
    0,
    "Teacher mounted management UI"
  )
  await evaluate(
    `window.allowTeacherLogin=true;window.profileOverrides={mustChangePassword:true,permissions:[]};window.mount('/login')`
  )
  await pause(300)
  for (const [id, value] of [
    ["persona", "teacher"],
    ["password", "TemporaryTeacher!2345"],
  ]) {
    await evaluate(`(() => {
      const input = document.getElementById(${JSON.stringify(id)})
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  await evaluate(`document.querySelector('button[type="submit"]').click()`)
  await pause(700)
  assert.deepEqual(await evaluate("window.loginCredentials"), {
    persona: "teacher",
    password: "TemporaryTeacher!2345",
  })
  assert(
    await evaluate(
      `document.body.textContent.includes('Create Your Private Password')`
    ),
    "A temporary teacher password did not show the first-login prompt"
  )
  assert(
    await evaluate(
      `document.body.textContent.includes('Replace your temporary password')`
    )
  )
  assert(!(await evaluate(`document.body.textContent.includes('roll number')`)))
  assert.equal(
    await evaluate("window.workspaceMounts"),
    0,
    "Temporary-password account mounted protected workspace"
  )
  for (const [id, value] of [
    ["initial-current", "TemporaryTeacher!2345"],
    ["initial-new", "PrivateTeacher!2345"],
    ["initial-confirm", "PrivateTeacher!2345"],
  ]) {
    await evaluate(`(() => {
      const input = document.getElementById(${JSON.stringify(id)})
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  await evaluate(
    `window.rejectPasswordChange=true;document.querySelector('button[type="submit"]').click()`
  )
  await pause(500)
  assert(
    await evaluate(
      `document.body.textContent.includes('Current password is incorrect.')`
    )
  )
  assert.equal(await evaluate("window.workspaceMounts"), 0)
  await evaluate(
    `window.rejectPasswordChange=false;document.querySelector('button[type="submit"]').click()`
  )
  await pause(700)
  assert.equal(await evaluate("window.workspaceMounts"), 1)
  assert(
    await evaluate(`document.body.textContent.includes('PRIVATE WORKSPACE')`)
  )
  assert.deepEqual(await evaluate("window.passwordChanges"), {
    currentPassword: "TemporaryTeacher!2345",
    newPassword: "PrivateTeacher!2345",
  })
  assert(await evaluate(`document.cookie.includes('refresh=private-refresh')`))
  await evaluate(
    `window.allowTeacherLogin=false;window.profileOverrides={mustChangePassword:false};window.mount()`
  )
  await pause(500)
  assert(
    !(await evaluate(
      `document.body.textContent.includes('Create Your Private Password')`
    )),
    "An already changed password prompted again"
  )
  console.log(
    "Passed: first-login teacher password prompt blocks workspace, displays errors, rotates tokens, and unlocks only after replacement."
  )
  const cache = await evaluate("window.cacheCheck()")
  assert(cache.before > 0)
  assert.equal(cache.after, 0)
  await evaluate("window.startLateResponse()")
  for (let i = 0; i < 100; i++) {
    if (await evaluate("Boolean(window.releasePrivate)")) break
    await pause(50)
  }
  assert(
    await evaluate("window.switchAndRelease()"),
    "Old-account response was accepted"
  )
  await evaluate("window.startLateRefresh()")
  for (let i = 0; i < 100; i++) {
    if (await evaluate("Boolean(window.releaseRefresh)")) break
    await pause(50)
  }
  const late = await evaluate("window.switchAndReleaseRefresh()")
  assert(late.cancelled)
  assert.equal(late.access, "new-access")
  console.log(
    "Passed: stale account responses and late token refresh are rejected."
  )
  console.log(
    "Passed: no protected render before validation; expired access restored with refresh; invalid login preserves session; transient refresh failure supports retry; teacher denied admin route; logout clears cached records."
  )

  await evaluate(
    `window.profileOverrides={isSuperuser:true};window.holdRefresh=false;window.mount('/subjects')`
  )
  await pause(700)
  await evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.textContent==='Import').click()`
  )
  await pause(250)
  await evaluate(
    `window.importDialog=document.querySelector('[role="dialog"]');window.importOverlay=document.querySelector('[data-slot="dialog-overlay"]');window.programTrigger=document.querySelector('[aria-label="Program to import into"]');void 0`
  )
  const selectProgram = async (index) => {
    await evaluate(`window.programTrigger.click()`)
    await pause(200)
    await evaluate(
      `document.querySelectorAll('[role="option"]')[${index}].click()`
    )
    await pause(250)
    assert(
      await evaluate(
        `window.importDialog===document.querySelector('[role="dialog"]') && window.importOverlay===document.querySelector('[data-slot="dialog-overlay"]') && window.programTrigger===document.querySelector('[aria-label="Program to import into"]')`
      ),
      "Choosing a program recreated the import modal or its selector"
    )
    assert(
      await evaluate(`document.activeElement===window.programTrigger`),
      "Choosing a program lost focus"
    )
  }
  await selectProgram(0)
  await evaluate(
    `window.holdPreview=true;window.releasePreview=null;window.chooseCsv('old-program.csv')`
  )
  for (let i = 0; i < 100; i++) {
    if (await evaluate("Boolean(window.releasePreview)")) break
    await pause(50)
  }
  assert(await evaluate("Boolean(window.releasePreview)"))
  await selectProgram(1)
  await evaluate(`window.holdPreview=false;window.releasePreview()`)
  await pause(350)
  assert(
    await evaluate(
      `document.querySelector('input[type="file"]').files.length===0 && !window.importDialog.textContent.includes('old-program.csv') && !window.importDialog.textContent.includes('To Create') && [...window.importDialog.querySelectorAll('button')].find(b=>b.textContent==='Import').disabled`
    ),
    "A previous program's preview survived the destination change"
  )
  await evaluate(`window.chooseCsv('new-program.csv')`)
  await pause(350)
  assert(
    await evaluate(
      `Boolean([...window.importDialog.querySelectorAll('button')].find(b=>b.textContent==='Import 1 subject' && !b.disabled))`
    )
  )
  await selectProgram(0)
  assert(
    await evaluate(
      `!window.importDialog.textContent.includes('new-program.csv') && !window.importDialog.textContent.includes('To Create')`
    ),
    "A completed preview survived the destination change"
  )
  await evaluate(`window.chooseCsv('confirmed-program.csv')`)
  await pause(350)
  await evaluate(
    `[...window.importDialog.querySelectorAll('button')].find(b=>b.textContent==='Import 1 subject').click()`
  )
  await pause(500)
  assert.deepEqual(await evaluate("window.importRequests"), [
    { commit: false, program: "1", file: "old-program.csv" },
    { commit: false, program: "2", file: "new-program.csv" },
    { commit: false, program: "1", file: "confirmed-program.csv" },
    { commit: true, program: "1", file: "confirmed-program.csv" },
  ])
  assert.equal(await evaluate("document.querySelector('[role=dialog]')"), null)
  await evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.textContent==='Import').click()`
  )
  await pause(250)
  assert(
    await evaluate(
      `document.querySelector('input[type="file"]').files.length===0 && !document.querySelector('[role="dialog"]').textContent.includes('To Create')`
    ),
    "Reopening retained an old preview"
  )
  console.log(
    "Passed: subject and student destination changes keep the modal mounted and focused; changing programs clears pending and completed previews; only the freshly previewed file can be committed."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
