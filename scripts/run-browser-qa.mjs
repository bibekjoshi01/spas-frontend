/* global process */
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

if (Number(process.versions.node.split(".")[0]) < 22)
  throw new Error("Browser QA requires Node 22+ and Chrome (or CHROME_BIN).")

const suites = process.argv.includes("--smoke")
  ? ["session", "student-status", "requests"]
  : [
      "session",
      "student-portal",
      "responsive",
      "internal-evaluation",
      "assignments",
      "accounts",
      "student-status",
      "loading",
      "requests",
      "a11y",
    ]

// Several legacy suites share a debugging port; Vite suites with API overrides
// also share the dependency cache. Always run them sequentially.
for (const suite of suites) {
  console.log(`Checking ${suite}…`)
  const script = fileURLToPath(
    new URL(`./qa-${suite}-browser.mjs`, import.meta.url)
  )
  const result = spawnSync(process.execPath, [script], {
    stdio: "inherit",
    env: process.env,
    timeout: 240_000,
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}
