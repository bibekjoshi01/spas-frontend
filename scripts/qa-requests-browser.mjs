/* global process */
import assert from "node:assert/strict"
import { createServer as createHttpServer } from "node:http"
import { fileURLToPath } from "node:url"
import { createServer } from "vite"
import { openBrowser, pause } from "./qa/browser.mjs"

// Exercise the shipped Axios adapter over real local HTTP, including sockets
// that never respond. No live service, college account or data is contacted.
const root = fileURLToPath(new URL("../", import.meta.url))
let mode = "success"
let refreshCalls = 0
let writes = 0
const held = []
const json = (res, status, data) => {
  if (res.destroyed) return
  res
    .writeHead(status, { "Content-Type": "application/json" })
    .end(JSON.stringify(data))
}
const api = createHttpServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Headers", "authorization,content-type")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
  if (req.method === "OPTIONS") return res.writeHead(204).end()
  if (req.url.endsWith("/token/refresh")) {
    refreshCalls++
    let body = ""
    for await (const chunk of req) body += chunk
    const { refresh } = JSON.parse(body)
    if (mode === "hold") {
      held.push({ res, refresh })
      return
    }
    if (mode === "hang") return
    return json(res, 200, { access: `renewed-${refresh}` })
  }
  if (req.url === "/api/hang") {
    if (req.method === "POST") writes++
    return
  }
  if (!req.headers.authorization?.startsWith("Bearer renewed-"))
    return json(res, 401, { detail: "Expired access" })
  json(res, 200, { ok: true })
})
await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve))
const server = await createServer({
  root,
  define: {
    "import.meta.env.VITE_API_URL": JSON.stringify(
      `http://127.0.0.1:${api.address().port}/api/`
    ),
  },
  server: { host: "127.0.0.1", port: 0, strictPort: false },
  plugins: [
    {
      name: "requests-qa",
      configureServer(vite) {
        vite.middlewares.use("/requests-qa", (_req, res) => {
          res.setHeader("Content-Type", "text/html")
          res.end(
            `<html><body><script type="module" src="/scripts/qa/requests-harness.js"></script></body></html>`
          )
        })
      },
    },
  ],
})
let browser
try {
  await server.listen()
  browser = await openBrowser()
  const { send, evaluate, wait } = browser
  await send("Page.navigate", {
    url: `http://127.0.0.1:${server.httpServer.address().port}/requests-qa`,
  })
  await wait("window.ready")
  assert.equal(await evaluate("client.defaults.timeout"), 60_000)
  await evaluate("auth.setTokens({access:'expired',refresh:'timeout-session'})")
  const read = await evaluate("result(client.get('hang',{timeout:120}))")
  assert.match(read.message, /timed out.*try again/i)
  const write = await evaluate(
    "result(client.post('hang',{value:1},{timeout:120}))"
  )
  assert.match(write.message, /may have been saved/i)
  assert.equal(writes, 1, "A timed-out write was replayed")
  mode = "hang"
  const started = Date.now()
  const failures = await evaluate(
    "Promise.all([result(client.get('protected')),result(client.get('protected'))])"
  )
  assert(failures.every((r) => /Session renewal timed out/.test(r.message)))
  assert.equal(refreshCalls, 1, "Concurrent calls did not share refresh")
  assert(Date.now() - started < 22_000, "Refresh did not respect its deadline")
  assert.equal(await evaluate("auth.getRefresh()"), "timeout-session")
  mode = "success"
  assert.equal((await evaluate("result(client.get('protected'))")).ok, true)
  assert.equal(refreshCalls, 2, "Failed renewal prevented a later retry")

  mode = "hold"
  await evaluate(`auth.setTokens({access:'expired',refresh:'cancel-session'});
    window.controller=new AbortController();
    window.first=result(client.get('protected'));
    window.cancelled=null;
    window.second=result(client.get('protected',{signal:controller.signal})).then(r=>window.cancelled=r);void 0;`)
  for (let i = 0; i < 100 && !held.length; i++) await pause(20)
  assert.equal(held.length, 1)
  await evaluate("controller.abort()")
  await wait(
    "window.cancelled?.cancelled",
    "Waiting caller cancels without waiting for renewal"
  )
  const active = held.shift()
  json(active.res, 200, { access: `renewed-${active.refresh}` })
  assert.equal((await evaluate("first")).ok, true)

  await evaluate(
    `auth.setTokens({access:'expired',refresh:'old-session'});window.old=result(client.get('protected'));void 0;`
  )
  for (let i = 0; i < 100 && !held.length; i++) await pause(20)
  assert.equal(held.length, 1)
  await evaluate(
    `auth.setTokens({access:'expired',refresh:'new-session'});window.next=result(client.get('protected'));void 0;`
  )
  for (let i = 0; i < 100 && held.length < 2; i++) await pause(20)
  assert.equal(
    held.length,
    2,
    "New account queued behind another account's renewal"
  )
  json(held.shift().res, 401, { detail: "Old session revoked" })
  assert.equal((await evaluate("old")).cancelled, true)
  assert.equal(await evaluate("auth.getRefresh()"), "new-session")
  const next = held.shift()
  json(next.res, 200, { access: `renewed-${next.refresh}` })
  assert.equal((await evaluate("window.next")).ok, true)
  assert.equal(await evaluate("auth.getAccess()"), "renewed-new-session")
  assert.deepEqual(browser.errors, [])
  console.log(
    "Passed: real HTTP deadlines, shared bounded refresh, cancellation, retry recovery, account-isolated renewal, stale failure rejection and no automatic timed-out mutation replay."
  )
} finally {
  await browser?.close()
  await server.close()
  api.closeAllConnections()
  await new Promise((resolve) => api.close(resolve))
}
