import { accessSync, constants } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"

import { createProcessRunner } from "@workbench/processes-node"

/** git's executable on the Host's PATH, as an absolute path. */
function git() {
  for (const folder of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(folder)) continue
    const candidate = join(folder, "git")
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // Not here.
    }
  }
  throw new Error("These tests need git on PATH")
}

/**
 * Run git in `folder` as the Host starts every process, through the
 * Process Runner (adr/0008), with `home` as its HOME; throw if it fails.
 */
export async function runGit(folder: string, args: string[], home: string) {
  const child = createProcessRunner().start({
    project: folder,
    purpose: "git",
    command: git(),
    args,
    cwd: folder,
    env: { PATH: process.env.PATH ?? "", HOME: home },
  })
  const exit = await child.exited
  if (exit.code !== 0) throw new Error(`git ${args.join(" ")} failed`)
}
