import { readdir, stat } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"

import type { HostFolders } from "@workbench/projects"
import type { ProcessRunner } from "@workbench/sandbox"

import { runGit } from "./git.ts"

export type HostFoldersOptions = {
  /** The Host's home directory: where browsing starts and what `~` means. */
  home: string
  /** Starts git, as every process starts (adr/0008). */
  runner: ProcessRunner
  /** Whose variables git's environment is built from: the Host's by default. */
  environment?: Record<string, string | undefined>
}

/**
 * Folders on the Host, for the Workbench's folder browser and for reading
 * a Project's current git branch.
 */
export function hostFolders(options: HostFoldersOptions): HostFolders {
  const home = resolve(options.home)
  const environment = options.environment ?? process.env
  return {
    async list(requested) {
      const target = expand(requested, home)
      const entries = await readEntries(target, home)
      const folders: string[] = []
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue
        if (entry.isDirectory()) {
          folders.push(entry.name)
        } else if (entry.isSymbolicLink()) {
          const linked = await stat(join(target, entry.name)).catch(
            () => undefined
          )
          if (linked?.isDirectory()) folders.push(entry.name)
        }
      }
      folders.sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      )
      const up = dirname(target)
      return {
        path: target,
        parent: up === target ? null : up,
        home,
        folders,
      }
    },

    async branch(project) {
      const raw = await runGit(options.runner, environment, project, [
        "rev-parse",
        "--abbrev-ref",
        "HEAD",
      ])
      const name = raw?.trim()
      if (!name) return null
      if (name !== "HEAD") return name
      const short = await runGit(options.runner, environment, project, [
        "rev-parse",
        "--short",
        "HEAD",
      ])
      return short?.trim() || null
    },
  }
}

function expand(requested: string | undefined, home: string) {
  const trimmed = requested?.trim()
  if (!trimmed || trimmed === "~") return home
  if (trimmed.startsWith("~/")) return resolve(home, trimmed.slice(2))
  return resolve(trimmed)
}

async function readEntries(target: string, home: string) {
  try {
    return await readdir(target, { withFileTypes: true })
  } catch (error) {
    throw new Error(unreadable(target, home, error as NodeJS.ErrnoException), {
      cause: error,
    })
  }
}

function unreadable(
  target: string,
  home: string,
  error: NodeJS.ErrnoException
) {
  const shown =
    target === home
      ? "~"
      : target.startsWith(`${home}/`)
        ? `~${target.slice(home.length)}`
        : target
  if (error.code === "EACCES" || error.code === "EPERM")
    return `Can't open ${shown}: permission denied`
  if (error.code === "ENOENT") return `Can't open ${shown}: no such folder`
  if (error.code === "ENOTDIR") return `Can't open ${shown}: not a folder`
  return `Can't open ${shown}: ${error.message}`
}
