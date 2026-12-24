import { spawn } from "node:child_process"
import { delimiter } from "node:path"

/*
 * The person's PATH, as their login shell sets it. Opened from Finder or
 * the Dock, Desktop inherits launchd's PATH (/usr/bin:/bin:/usr/sbin:/sbin
 * …), not the one their shell builds, and the Host it starts inherits it in
 * turn: then no `claude` is found for the Claude Code provider, and none of
 * the tools an Agent runs (node, pnpm, gh, Homebrew's) are either. So
 * Desktop asks the login shell once, as VS Code does, and hands the Host
 * what it says.
 */

export type LoginShellPathOptions = {
  /** The login shell; `$SHELL`, else /bin/zsh (macOS's default). */
  shell?: string
  /** The PATH to keep if the shell can't say, and to merge in if it can. */
  currentPath?: string
  /** How long to wait for the shell before killing it. */
  timeoutMs?: number
}

/**
 * Run the login shell as a login, interactive one (so both its profile and
 * its rc files run) and read the PATH it prints between two markers, so
 * whatever the rc files print themselves is ignored. Never throws and never
 * waits past the timeout: on any failure, the current PATH.
 */
export async function loginShellPath(
  options: LoginShellPathOptions = {}
): Promise<string> {
  const shell = options.shell ?? (process.env.SHELL || "/bin/zsh")
  const current = options.currentPath ?? process.env.PATH ?? ""
  const timeoutMs = options.timeoutMs ?? 5000
  const read = await new Promise<string | undefined>((resolve) => {
    const mark = `__WORKBENCH_PATH_${process.pid}_${Date.now()}__`
    let out = ""
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(
        shell,
        ["-l", "-i", "-c", `printf '%s%s%s' '${mark}' "$PATH" '${mark}'`],
        { stdio: ["ignore", "pipe", "ignore"], env: process.env }
      )
    } catch {
      return resolve(undefined)
    }
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      resolve(undefined)
    }, timeoutMs)
    child.stdout?.setEncoding("utf8")
    child.stdout?.on("data", (chunk: string) => (out += chunk))
    child.once("error", () => {
      clearTimeout(timer)
      resolve(undefined)
    })
    child.once("close", (code) => {
      clearTimeout(timer)
      if (code !== 0) return resolve(undefined)
      const start = out.indexOf(mark)
      const end = out.indexOf(mark, start + mark.length)
      resolve(
        start < 0 || end < 0 ? undefined : out.slice(start + mark.length, end)
      )
    })
  })
  return read?.trim() ? mergePaths(read.trim(), current) : current
}

/** `first`'s entries, then `second`'s not already there; each once, in order. */
export function mergePaths(first: string, second: string) {
  const entries = [...first.split(delimiter), ...second.split(delimiter)]
  return [...new Set(entries.filter(Boolean))].join(delimiter)
}
