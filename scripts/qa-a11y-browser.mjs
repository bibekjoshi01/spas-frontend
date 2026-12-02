import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { createServer } from "vite"
import { openBrowser, pause } from "./qa/browser.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const require = createRequire(import.meta.url)
const axe = await readFile(require.resolve("axe-core/axe.min.js"), "utf8")
const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 0, strictPort: false },
  plugins: [
    {
      name: "accessibility-qa",
      configureServer(vite) {
        vite.middlewares.use("/a11y-qa", (_req, res) => {
          res.setHeader("Content-Type", "text/html")
          res.end(
            `<html lang="en"><head><title>SPAS accessibility regression</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/index.css"></head><body><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module" src="/scripts/qa/responsive-harness.jsx"></script></body></html>`
          )
        })
      },
    },
  ],
})
let browser
const results = []
try {
  await server.listen()
  browser = await openBrowser()
  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.httpServer.address().port}/a11y-qa`,
  })
  await browser.wait("window.ready")
  await browser.send("Runtime.evaluate", { expression: axe })
  const routes = [
    "/login",
    "/dashboard",
    "/classes/1",
    "/attendance/1/2026-01-09",
    "/people/students",
    "/student",
  ]
  for (const width of [390, 1280]) {
    await browser.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width === 390,
    })
    for (const dark of [false, true]) {
      for (const route of routes) {
        await browser.evaluate(
          `localStorage.setItem('theme',${JSON.stringify(dark ? "dark" : "light")});window.mountResponsive(${JSON.stringify(route)});void 0;`
        )
        await pause(500)
        assert.equal(
          await browser.evaluate(
            "document.documentElement.classList.contains('dark')"
          ),
          dark
        )
        await browser.evaluate("document.fonts.ready")
        const violations = await browser.evaluate(
          `axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))`
        )
        results.push({
          route,
          width,
          theme: dark ? "dark" : "light",
          violations,
        })
      }
    }
  }
  const path = join(tmpdir(), "spas-a11y-results.json")
  await writeFile(path, JSON.stringify(results, null, 2))
  const failed = results.filter((r) => r.violations.length)
  assert.equal(
    failed.length,
    0,
    `Accessibility findings: ${JSON.stringify(failed.map(({ route, width, theme, violations }) => ({ route, width, theme, rules: violations.map((v) => v.id) })))}; full report: ${path}`
  )
  console.log(
    `Passed: ${results.length} Chrome accessibility scans against WCAG A/AA tags, phone/desktop and light/dark. Automated scanning supplements, and does not replace, screen-reader and real-device testing.`
  )
} finally {
  await browser?.close()
  await server.close()
}
