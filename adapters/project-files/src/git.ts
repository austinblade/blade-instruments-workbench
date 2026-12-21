import { accessSync, constants } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"

import type { ProcessRunner } from "@workbench/sandbox"

/** The Host's environment variables git keeps; nothing else passes. */
const PASSED_ENV = ["PATH", "HOME"] as const

/**
 * Run `git` with `args` in `project`, returning stdout as utf8 when git
 * exits 0, or undefined when git is missing or fails.
 */
export async function runGit(
  runner: ProcessRunner,
  environment: Record<string, string | undefined>,
  project: string,
  args: string[]
) {
  const git = onPath("git", environment.PATH)
  if (!git) return undefined
  const env: Record<string, string> = {}
  for (const name of PASSED_ENV) {
    const value = environment[name]
    if (value !== undefined) env[name] = value
  }
  const child = runner.start({
    project,
    purpose: "git",
    command: git,
    args,
    cwd: project,
    env,
  })
  const chunks: Uint8Array[] = []
  child.onStdout((chunk) => chunks.push(chunk))
  const exit = await child.exited
  if (exit.code !== 0) return undefined
  return Buffer.concat(chunks).toString("utf8")
}

/** `name`'s executable on `path`, as an absolute path, if there is one. */
function onPath(name: string, path = "") {
  for (const folder of path.split(delimiter)) {
    if (!isAbsolute(folder)) continue
    const candidate = join(folder, name)
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // Not here.
    }
  }
  return undefined
}
