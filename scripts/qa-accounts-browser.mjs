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
  server: { host: "127.0.0.1", port: 3201, strictPort: true },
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
    "--remote-debugging-port=9241",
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
      targets = await (await fetch("http://127.0.0.1:9241/json")).json()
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
  await send("Page.navigate", { url: "http://127.0.0.1:3201/export-check" })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready === true")) break
    await pause(100)
  }
  assert(await evaluate("window.ready === true"))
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

  const chooseStatus = async (value) => {
    await evaluate(
      `document.querySelector('[aria-label="Filter Accounts By Status"]').click()`
    )
    await pause(150)
    await evaluate(
      `[...document.querySelectorAll('[role="option"]')].find(option=>option.textContent===${JSON.stringify(value)}).click()`
    )
    await pause(300)
  }
  const usersRequest = () =>
    evaluate(
      `window.requests.filter(r=>r.url.endsWith('/users')).at(-1).params`
    )
  const openRestore = async () => {
    await evaluate(
      `document.querySelector('[aria-label="Restore archived.staff"]').click()`
    )
    await pause(200)
  }
  for (const width of [390, 1280]) {
    await viewport(width)
    await evaluate(
      `window.resetAccountFixtures();window.fixtureMode='accounts-success';window.mountResponsive('/people/accounts')`
    )
    await pause(450)
    let params = await usersRequest()
    assert.equal(params.is_archived, "false")
    assert.equal(params.is_active, undefined)
    await evaluate(`document.querySelector('[aria-label="Next page"]').click()`)
    await pause(200)
    assert.equal((await usersRequest()).offset, 10)
    await chooseStatus("Active Accounts")
    params = await usersRequest()
    assert.equal(params.is_active, "true")
    assert.equal(params.is_archived, "false")
    assert.equal(params.offset, 0)
    await chooseStatus("Inactive Accounts")
    params = await usersRequest()
    assert.equal(params.is_active, "false")
    assert(
      await evaluate(
        `document.querySelectorAll('tbody tr').length===1&&document.querySelector('tbody tr td:nth-child(3)').textContent==='inactive.staff'`
      )
    )
    await chooseStatus("Archived Accounts")
    params = await usersRequest()
    assert.equal(params.is_archived, "true")
    assert.equal(params.is_active, undefined)
    assert(
      await evaluate(
        `document.querySelector('tbody').textContent.includes('Archived')&&document.querySelector('[aria-label="Restore archived.staff"]')&&!document.querySelector('[aria-label="Edit archived.staff"]')&&!document.querySelector('[aria-label="Archive archived.staff"]')&&!document.querySelector('[aria-label="Roles for archived.staff"]')`
      )
    )
    await screenshot(`accounts-archived-${width}`)
    await openRestore()
    assert(
      await evaluate(
        `(()=>{const d=document.querySelector('[role="dialog"]');const r=d.getBoundingClientRect();return d.textContent.includes('unarchived and made active')&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth})()`
      )
    )
    await click("Cancel")
    assert.equal(await evaluate(`window.accountWrites.length`), 0)
  }
  await evaluate(`window.fixtureMode='accounts-conflict'`)
  await openRestore()
  await click("Restore Account")
  assert(
    await evaluate(
      `document.querySelector('[role="dialog"]').textContent.includes('This email is already used by a current account.')&&window.accountRows.find(r=>r.id===4).isArchived`
    )
  )
  await screenshot("accounts-restore-conflict")
  await click("Cancel")
  await evaluate(`window.fixtureMode='accounts-success'`)
  await openRestore()
  await click("Restore Account")
  assert(
    await evaluate(
      `!document.querySelector('[role="dialog"]')&&window.accountRows.find(r=>r.id===4).isActive&&!window.accountRows.find(r=>r.id===4).isArchived&&window.accountRows.find(r=>r.id===4).archivedAt===null`
    )
  )
  await click("Clear Filters")
  await evaluate(
    `(()=>{const input=document.querySelector('[aria-label="Search Accounts"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'archived.staff');input.dispatchEvent(new Event('input',{bubbles:true}))})()`
  )
  await pause(300)
  assert(
    await evaluate(
      `document.querySelector('tbody').textContent.includes('archived.staff')&&document.querySelector('tbody').textContent.includes('Active')&&document.querySelector('[aria-label="Edit archived.staff"]')&&!document.querySelector('[aria-label="Restore archived.staff"]')`
    )
  )
  assert.equal((await usersRequest()).search, "archived.staff")
  assert.equal((await usersRequest()).is_archived, "false")
  await evaluate(
    `window.resetAccountFixtures();window.fixtureMode='accounts-view-only';window.mountResponsive('/people/accounts')`
  )
  await pause(450)
  await chooseStatus("Archived Accounts")
  assert(
    await evaluate(
      `document.querySelector('tbody').textContent.includes('archived.staff')&&!document.querySelector('[aria-label^="Restore "]')&&!document.querySelector('[aria-label^="Edit "]')`
    )
  )
  console.log(
    "Passed: current/active/inactive/archived account filters, pagination reset, search, mobile/desktop layout, restore confirmation/cancellation, inline conflict errors, active restored records and view-only permission gating. All HTTP responses were local fixtures."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
