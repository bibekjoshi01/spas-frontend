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
  define: {
    "import.meta.env.VITE_API_URL": JSON.stringify(""),
    "import.meta.env.VITE_TENANT_SLUG": JSON.stringify(""),
    "import.meta.env.VITE_PUBLIC_APP_BASE_URL":
      JSON.stringify("127.0.0.1:3203"),
    "import.meta.env.VITE_PUBLIC_APP_HTTP_SCHEME": JSON.stringify("http://"),
  },
  server: { host: "127.0.0.1", port: 3203, strictPort: true },
  plugins: [
    {
      name: "export-check",
      configureServer(server) {
        server.middlewares.use(
          "/v1/external/tenant-resolution",
          (_req, res) => {
            res.setHeader("Access-Control-Allow-Origin", "*")
            // Keep this request open until the client's abort deadline.
          }
        )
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
    "--remote-debugging-port=9243",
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
      targets = await (await fetch("http://127.0.0.1:9243/json")).json()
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
  await send("Page.navigate", { url: "http://127.0.0.1:3203/export-check" })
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

  await send("Network.enable")
  await send("Network.setBlockedURLs", { urls: ["*/src/main.tsx*"] })
  await send("Page.navigate", { url: "http://127.0.0.1:3203/" })
  await pause(350)
  assert(
    await evaluate(
      `!!document.querySelector('.boot-inner')&&document.body.textContent.includes('Opening Your Workspace')`
    ),
    "Initial HTML has a blank startup screen"
  )
  await screenshot("loading-first-paint")
  await send("Network.setBlockedURLs", { urls: [] })
  await send("Page.navigate", { url: "http://127.0.0.1:3203/export-check" })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready===true")) break
    await pause(100)
  }
  await viewport(390)
  await evaluate(`window.mountResponsive('/qa-loading')`)
  await pause(300)
  assert(
    await evaluate(
      `!!document.querySelector('[data-slot="loading-region"][aria-busy="true"]')&&document.body.textContent.includes('Loading Records')&&!document.querySelector('[aria-label="Record Note"]')`
    )
  )
  await pause(8200)
  assert(
    await evaluate(
      `document.body.textContent.includes('This is taking longer than usual')`
    ),
    "Slow loading has no explanation"
  )
  for (const theme of ["light", "dark"]) {
    await evaluate(`localStorage.setItem('theme',${JSON.stringify(theme)})`)
    for (const width of [320, 390, 1280]) {
      await viewport(width)
      await evaluate(`window.mountResponsive('/qa-loading')`)
      await pause(250)
      assert(
        await evaluate(`document.documentElement.scrollWidth<=innerWidth`),
        "Loading placeholders overflow the page"
      )
      await screenshot(`loading-table-${theme}-${width}`)
    }
  }
  await evaluate(`window.setLoadingPhase('loaded')`)
  await pause(100)
  await evaluate(
    `(()=>{const input=document.querySelector('[aria-label="Record Note"]');input.value='Keep this note';input.dispatchEvent(new Event('input',{bubbles:true}));window.noteElement=input})()`
  )
  await evaluate(`window.setLoadingPhase('refresh')`)
  await pause(250)
  assert(
    await evaluate(
      `document.querySelector('[aria-label="Record Note"]')===window.noteElement&&window.noteElement.value==='Keep this note'&&document.body.textContent.includes('Last Loaded Student Record')&&document.body.textContent.includes('Updating Records')&&document.querySelector('[aria-label="Search Records"]').matches(':enabled')&&[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Note').matches(':disabled')&&document.querySelector('[aria-label="Next page"]').disabled`
    ),
    "Refresh removed data, lost a draft, blocked filters or enabled stale actions"
  )
  await evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Note').click()`
  )
  assert.equal(
    await evaluate(`document.querySelector('[data-qa-writes]').textContent`),
    "0 writes"
  )
  await screenshot("loading-refresh")
  await evaluate(`window.setLoadingPhase('temporary-error')`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('Could Not Refresh Data')&&document.body.textContent.includes('Last Loaded Student Record')&&document.querySelector('[aria-label="Record Note"]')===window.noteElement&&window.noteElement.value==='Keep this note'`
    ),
    "A temporary error wiped cached content or the note"
  )
  await screenshot("loading-retry-with-data")
  await click("Try Again")
  assert(
    await evaluate(
      `document.querySelector('[aria-label="Record Note"]')===window.noteElement`
    )
  )
  await evaluate(`window.setLoadingPhase('updated')`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('Updated Student Record')&&document.querySelector('[aria-label="Record Note"]').value==='Keep this note'&&[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Note').matches(':enabled')`
    )
  )
  await evaluate(`window.setLoadingPhase('denied')`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('Access denied.')&&!document.body.textContent.includes('Updated Student Record')&&!document.querySelector('[aria-label="Record Note"]')`
    ),
    "Denied access retained protected content"
  )
  await evaluate(`window.setLoadingPhase('first-error')`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('Could Not Load Data')&&!document.body.textContent.includes('Last Loaded Student Record')`
    )
  )
  await evaluate(`window.setLoadingPhase('empty')`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('No Records')&&!document.querySelector('[data-slot="loading-region"]')`
    )
  )
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  })
  await evaluate(`window.setLoadingPhase('initial')`)
  await pause(100)
  assert(
    await evaluate(
      `getComputedStyle(document.querySelector('[data-slot="skeleton"]'),'::after').animationName==='none'&&getComputedStyle(document.querySelector('[data-slot="loading-region"] svg')).animationName==='none'`
    ),
    "Reduced motion still animates placeholders or spinners"
  )
  await evaluate(`window.mountResponsive('/qa-workspace-loading')`)
  await pause(150)
  assert(
    await evaluate(
      `getComputedStyle(document.querySelector('.loading-track > span')).animationName==='none'&&document.querySelector('[data-slot="workspace-loader"]').getAttribute('aria-busy')==='true'`
    )
  )
  await screenshot("loading-workspace-reduced-motion")
  await evaluate(`window.setWorkspaceError(true)`)
  await pause(100)
  assert(
    await evaluate(
      `document.body.textContent.includes('Could Not Open Your Workspace')&&!document.querySelector('.loading-track')`
    )
  )
  await click("Try Again")
  assert(await evaluate(`!!document.querySelector('.loading-track')`))
  // Use an actual tenant hostname; the public lookup deliberately never answers.
  await send("Page.navigate", {
    url: "http://college.localhost:3203/export-check",
  })
  for (let i = 0; i < 100; i++) {
    if (await evaluate("window.ready===true")) break
    await pause(100)
  }
  const lookup = await evaluate(
    `(async()=>{const {tenantExists}=await import('/src/lib/utils/tenant.ts');const start=performance.now();return {exists:await tenantExists(),elapsed:performance.now()-start}})()`
  )
  assert.equal(lookup.exists, null)
  assert(
    lookup.elapsed >= 7500 && lookup.elapsed < 12000,
    `Tenant startup lookup did not stop at its deadline: ${JSON.stringify(lookup)}`
  )
  console.log(
    "Passed: first-paint/workspace loaders, responsive light/dark skeletons, slow-load feedback, retained data and form input, disabled stale actions, retry recovery, denied-access clearing, reduced motion, and bounded tenant discovery."
  )
} finally {
  socket?.close()
  browser.kill()
  await server.close()
}
