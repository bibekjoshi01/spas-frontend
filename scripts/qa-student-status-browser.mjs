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
  server: { host: "127.0.0.1", port: 3202, strictPort: true },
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
    "--remote-debugging-port=9242",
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
      targets = await (await fetch("http://127.0.0.1:9242/json")).json()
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
  await send("Page.navigate", { url: "http://127.0.0.1:3202/export-check" })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready === true")) break
    await pause(100)
  }
  assert(await evaluate("window.ready === true"))
  const click = async (text) => {
    assert(
      await evaluate(
        `Boolean([...document.querySelectorAll('button,a')].find(b=>b.textContent.trim()===${JSON.stringify(text)}))`
      ),
      `Missing button: ${text}`
    )
    await evaluate(
      `[...document.querySelectorAll('button,a')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`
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

  const statuses = ["STUDYING", "GRADUATED", "DROPPED_OUT", "TRANSFERRED"]
  for (const theme of ["light", "dark"]) {
    await evaluate(`localStorage.setItem('theme',${JSON.stringify(theme)})`)
    for (const width of [390, 1280]) {
      await viewport(width)
      await evaluate(
        `window.fixtureMode='student-status';window.mountResponsive('/people/students')`
      )
      await pause(450)
      const chips = await evaluate(
        `[...document.querySelectorAll('tbody [data-student-status]')].map(b=>({status:b.dataset.studentStatus,label:b.textContent,background:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color}))`
      )
      assert.deepEqual(
        chips.map((c) => c.status),
        statuses
      )
      assert.deepEqual(
        chips.map((c) => c.label),
        ["Studying", "Graduated", "Dropped Out", "Transferred"]
      )
      assert.equal(new Set(chips.map((c) => c.background)).size, 4)
      assert.equal(new Set(chips.map((c) => c.color)).size, 4)
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`))
      await screenshot(`student-status-${theme}-${width}`)
      for (let index = 0; index < 4; index++) {
        await evaluate(
          `[...document.querySelectorAll('button[aria-label^="Actions for "]')][${index}].click()`
        )
        await pause(120)
        await evaluate(
          `[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.startsWith('View Report')).click()`
        )
        await pause(400)
        const chip = await evaluate(
          `(()=>{const b=document.querySelector('[role="dialog"] [data-student-status]');return b&&{status:b.dataset.studentStatus,background:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color}})()`
        )
        assert(chip, "Student report lacks its status chip")
        assert.equal(chip.status, statuses[index])
        assert.equal(chip.background, chips[index].background)
        assert.equal(chip.color, chips[index].color)
        await evaluate(
          `document.querySelector('[role="dialog"] [data-slot="dialog-close"]').click()`
        )
        await pause(120)
      }
    }
  }
  for (const [raw, expected] of [
    ["head of the department", "Head of the Department"],
    ["admit a student", "Admit a Student"],
    ["export a PDF for CSIT-401", "Export a PDF for CSIT-401"],
    [
      "email sent to alex.sharma@example.edu.np",
      "Email Sent to alex.sharma@example.edu.np",
    ],
    ["download the CSV and PDF reports", "Download the CSV and PDF Reports"],
    ["Try again. The request failed.", "Try Again. The Request Failed."],
  ])
    assert.equal(
      await evaluate(`window.qaTitleCase(${JSON.stringify(raw)})`),
      expected
    )
  await evaluate(`window.mountResponsive('/dashboard')`)
  await pause(350)
  for (const caption of [
    "Today’s Attendance",
    "Attendance Rate",
    "Students Marked",
    "Classes Recorded",
  ]) {
    assert(
      await evaluate(
        `(()=>{const e=[...document.querySelectorAll('h2,p')].find(e=>e.textContent===${JSON.stringify(caption)});return e&&getComputedStyle(e).textTransform==='none'})()`
      ),
      `Dashboard caption casing is wrong: ${caption}`
    )
  }
  for (const type of ["success", "error", "warning", "info"]) {
    const expected = `${type[0].toUpperCase() + type.slice(1)} for the CSV Import`
    await evaluate(
      `window.qaNotify(${JSON.stringify(type)},${JSON.stringify(type + " for the CSV import")})`
    )
    await pause(100)
    assert(
      await evaluate(
        `[...document.querySelectorAll('[data-title]')].some(e=>e.textContent===${JSON.stringify(expected)})`
      ),
      `${type} toast does not use title case`
    )
  }
  await evaluate(`window.mountResponsive('/student')`)
  await pause(350)
  await click("Academic Record")
  assert(
    await evaluate(
      `document.querySelector('[data-student-status="STUDYING"]')?.textContent==='Studying'`
    ),
    "Student portal profile lacks its status chip"
  )
  console.log(
    "Passed: four distinct student-status colors match table/report/profile; mobile/desktop and light/dark layouts; dashboard title case; articles, acronyms, identifiers and all toast types."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
