/* global process */
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Local Chrome with an isolated profile and OS-assigned debugging port. */
export async function openBrowser() {
  if (typeof WebSocket === "undefined")
    throw new Error("Browser QA requires Node 22+ (native WebSocket).")
  const profile = await mkdtemp(join(tmpdir(), "spas-qa-browser-"))
  const child = spawn(
    process.env.CHROME_BIN ||
      (process.platform === "darwin"
        ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        : "google-chrome"),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  )
  let socket
  async function close() {
    socket?.close()
    child.kill()
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      pause(1500),
    ])
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL")
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    })
  }
  try {
    let port
    for (let i = 0; i < 100; i++) {
      try {
        port = Number(
          (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split(
            "\n"
          )[0]
        )
        break
      } catch {
        await pause(100)
      }
    }
    assert(port, "Chrome did not start")
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    socket = new WebSocket(
      targets.find((target) => target.type === "page").webSocketDebuggerUrl
    )
    await new Promise((resolve) =>
      socket.addEventListener("open", resolve, { once: true })
    )
    let sequence = 0
    const pending = new Map()
    const errors = []
    const listeners = new Set()
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data)
      if (message.method === "Runtime.exceptionThrown")
        errors.push(message.params.exceptionDetails)
      for (const listener of listeners) listener(message)
      if (pending.has(message.id)) {
        pending.get(message.id)(message)
        pending.delete(message.id)
      }
    })
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++sequence
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`Browser command timed out: ${method}`))
        }, 60_000)
        pending.set(id, (message) => {
          clearTimeout(timer)
          if (message.error) reject(new Error(JSON.stringify(message.error)))
          else resolve(message.result)
        })
        socket.send(JSON.stringify({ id, method, params }))
      })
    const evaluate = async (expression) => {
      const result = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })
      if (result.exceptionDetails)
        throw new Error(JSON.stringify(result.exceptionDetails))
      return result.result.value
    }
    const wait = async (expression, label = expression) => {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(expression)) return
        await pause(100)
      }
      throw new Error(
        `Timed out: ${label}; body=${await evaluate("document.body.textContent")}; errors=${JSON.stringify(errors)}`
      )
    }
    await send("Runtime.enable")
    await send("Page.enable")
    return { send, evaluate, wait, errors, listeners, close }
  } catch (error) {
    await close()
    throw error
  }
}
