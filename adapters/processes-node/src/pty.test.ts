import { tmpdir } from "node:os"

import { describe, expect, it } from "vitest"

import { createProcessRunner } from "./index.ts"

const runner = createProcessRunner()

describe("processes-node PTY", () => {
  it("runs an interactive shell, echoes input, resizes, and stops cleanly", async () => {
    const cwd = tmpdir()
    const pty = runner.startPty!({
      project: cwd,
      purpose: "terminal",
      command: "/bin/sh",
      args: [],
      cwd,
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        TERM: "xterm-256color",
      },
      cols: 80,
      rows: 24,
    })

    let output = ""
    const off = pty.onData((chunk) => {
      output += chunk
    })

    pty.resize(100, 30)
    pty.write("echo pty-works-42\r")

    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(
        () => reject(new Error(`Timed out waiting for output: ${output}`)),
        5_000
      )
      const check = setInterval(() => {
        if (output.includes("pty-works-42")) {
          clearInterval(check)
          clearTimeout(deadline)
          resolve()
        }
      }, 25)
    })

    off()
    const exit = await pty.stop()
    expect(output).toContain("pty-works-42")
    expect(exit).toBeDefined()
  })
})
