import { existsSync } from "node:fs"
import { basename, isAbsolute } from "node:path"

import type { ProcessRunner } from "@workbench/sandbox"
import type { RunningShell, ShellRunner } from "@workbench/terminals"

const ENV_ALLOWLIST = [
  "HOME",
  "PATH",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "SSH_AUTH_SOCK",
] as const

function resolveShell(): string {
  const fromEnv = process.env.SHELL
  if (fromEnv && isAbsolute(fromEnv) && existsSync(fromEnv)) return fromEnv
  if (existsSync("/bin/zsh")) return "/bin/zsh"
  return "/bin/sh"
}

function buildShellEnv(shell: string, home: string): Record<string, string> {
  const env: Record<string, string> = {
    HOME: home,
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    SHELL: shell,
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
  }
  for (const key of ENV_ALLOWLIST) {
    const value = process.env[key]
    if (value && !(key in env)) env[key] = value
  }
  return env
}

/**
 * Adapts the sandbox `ProcessRunner` (`startPty`) to `@workbench/terminals`'s
 * `ShellRunner` port, keeping contexts decoupled (adr/0008).
 */
export function createShellRunner({
  runner,
  home,
}: {
  runner: ProcessRunner
  home: string
}): ShellRunner {
  return {
    startShell({ project, cwd, cols, rows }): RunningShell {
      if (!runner.startPty) {
        throw new Error("ProcessRunner does not support interactive terminals")
      }
      const shell = resolveShell()
      const pty = runner.startPty({
        project,
        purpose: "terminal",
        command: shell,
        args: [],
        cwd,
        env: buildShellEnv(shell, home),
        cols,
        rows,
      })
      return {
        title: basename(shell) || "sh",
        write: (data) => pty.write(data),
        resize: (c, r) => pty.resize(c, r),
        onData: (listener) => pty.onData(listener),
        exited: pty.exited,
        stop: () => pty.stop(),
      }
    },
  }
}
