import { accessSync, constants } from "node:fs"
import { readdir } from "node:fs/promises"
import { delimiter, isAbsolute, join } from "node:path"

import type { ProjectFolder } from "@workbench/projects"
import type { ProcessRunner } from "@workbench/sandbox"

/** The most files a walk lists, so a huge folder can't stall a search. */
export const MOST_WALKED = 20_000

/** Folders a walk never enters: they are never what a person means. */
const SKIPPED = new Set([".git", "node_modules"])

/** The Host's environment variables git keeps; nothing else passes. */
const PASSED_ENV = ["PATH", "HOME"] as const

export type ProjectFilesOptions = {
  /** Starts git, as every process starts (adr/0008). */
  runner: ProcessRunner
  /** Whose variables git's environment is built from: the Host's by default. */
  environment?: Record<string, string | undefined>
}

/**
 * A Project's files (contexts/projects, Project File): those git keeps,
 * tracked or not but never ignored, when the Project is in a repository;
 * or else every file a walk of its folder finds.
 */
export function projectFiles(options: ProjectFilesOptions): ProjectFolder {
  const environment = options.environment ?? process.env
  return {
    async files(project) {
      const listed = await gitFiles(options.runner, environment, project)
      return listed ?? walk(project)
    },
  }
}

/** What `git ls-files` lists in `project`; undefined if git can't say. */
async function gitFiles(
  runner: ProcessRunner,
  environment: Record<string, string | undefined>,
  project: string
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
    args: ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    cwd: project,
    env,
  })
  const chunks: Uint8Array[] = []
  child.onStdout((chunk) => chunks.push(chunk))
  const exit = await child.exited
  if (exit.code !== 0) return undefined
  const text = Buffer.concat(chunks).toString("utf8")
  return [...new Set(text.split("\0").filter(Boolean))]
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

/**
 * Every file under `project`, as relative paths with forward slashes,
 * skipping .git, node_modules and dot-folders; at most `MOST_WALKED`.
 */
async function walk(project: string) {
  const files: string[] = []
  const folders = [""]
  for (let folder; (folder = folders.shift()) !== undefined;) {
    const entries = await readdir(join(project, folder), {
      withFileTypes: true,
    }).catch(() => [])
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name) && !entry.name.startsWith("."))
          folders.push(path)
      } else if (entry.isFile()) {
        files.push(path)
        if (files.length >= MOST_WALKED) return files
      }
    }
  }
  return files
}
