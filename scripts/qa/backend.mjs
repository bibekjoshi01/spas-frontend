/* global process */
import { spawn } from "node:child_process"
import { resolve, join } from "node:path"
import { pause } from "./browser.mjs"

/** These backend scripts refuse remote PostgreSQL and own their disposable DB. */
export async function startBackend(root, script) {
  const directory =
    process.env.SPAS_BACKEND_DIR || resolve(root, "../spas-backend")
  const child = spawn(
    join(directory, "venv/bin/python"),
    [join(directory, "scripts", script)],
    {
      cwd: directory,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
  let log = ""
  child.stderr.on("data", (data) => {
    log = (log + data).slice(-12000)
  })
  const close = async () => {
    if (child.exitCode !== null) return
    child.kill("SIGTERM")
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      pause(10_000),
    ])
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL")
      throw new Error(`Disposable backend did not shut down cleanly: ${log}`)
    }
  }
  try {
    const fixture = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Backend startup timed out: ${log}`)),
        120_000
      )
      let buffer = ""
      const exited = (code) => {
        clearTimeout(timer)
        reject(new Error(`Backend exited (${code}): ${log}`))
      }
      child.once("exit", exited)
      child.stdout.on("data", (data) => {
        buffer += data.toString()
        const lines = buffer.split("\n")
        buffer = lines.pop()
        for (const line of lines) {
          if (!line.startsWith('{"ready":')) continue
          clearTimeout(timer)
          child.removeListener("exit", exited)
          resolve(JSON.parse(line))
        }
      })
      child.once("error", (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    return { fixture, close, log: () => log }
  } catch (error) {
    await close()
    throw error
  }
}
