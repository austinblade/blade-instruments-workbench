import { accessSync, constants } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"

import type { ProcessRunner } from "@workbench/sandbox"

const PASSED_ENV = [
  "PATH",
  "HOME",
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
] as const

export type GitResult = {
  code: number
  stdout: string
  stderr: string
  stdoutBuffer: Buffer
}

export type GitRunner = (cwd: string, args: string[]) => Promise<GitResult>

export function createGitRunner(
  runner: ProcessRunner,
  environment: Record<string, string | undefined>
): GitRunner {
  return async (cwd, args) => {
    const git = onPath("git", environment.PATH)
    if (!git) {
      return {
        code: 127,
        stdout: "",
        stderr: "git is not installed on PATH",
        stdoutBuffer: Buffer.alloc(0),
      }
    }
    const env: Record<string, string> = {
      GIT_TERMINAL_PROMPT: "0",
    }
    for (const name of PASSED_ENV) {
      const value = environment[name]
      if (value !== undefined) env[name] = value
    }
    const child = runner.start({
      project: cwd,
      purpose: "git",
      command: git,
      args,
      cwd,
      env,
    })
    const outChunks: Uint8Array[] = []
    const errChunks: Uint8Array[] = []
    child.onStdout((chunk) => outChunks.push(chunk))
    child.onStderr((chunk) => errChunks.push(chunk))
    const exit = await child.exited
    const stdoutBuffer = Buffer.concat(outChunks)
    const stderr = Buffer.concat(errChunks).toString("utf8")
    return {
      code: exit.code ?? 1,
      stdout: stdoutBuffer.toString("utf8"),
      stderr,
      stdoutBuffer,
    }
  }
}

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
