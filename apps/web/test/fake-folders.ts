import type { Command } from "@workbench/host-api"

import type { FakeSkills } from "./fake-skills"

/*
 * The fake Host's Projects (fake-host.ts): files, folders, git branches,
 * refused opens, and Project/Skill queries.
 */

export class FakeFolders {
  private readonly home: string
  private readonly files = new Map<string, string[]>()
  private readonly branches = new Map<string, string | null>()
  private readonly tree = new Map<string, string[]>()
  private readonly unreadable = new Map<string, string>()
  private readonly refused = new Map<string, string>()

  constructor(home: string) {
    this.home = home
  }

  resolve(path: string) {
    return path.replace(/^~(?=\/|$)/, this.home)
  }

  holds(path: string, files: string[]) {
    this.files.set(this.resolve(path), files)
  }

  refuseOpen(path: string, message: string) {
    this.refused.set(this.resolve(path), message)
  }

  checkOpen(path: string) {
    const resolved = this.resolve(path)
    const message = this.refused.get(resolved)
    if (message) throw new Error(message)
    return resolved
  }

  run(
    command: Command,
    skills: FakeSkills,
    projectOf: (sessionId: string) => string
  ) {
    switch (command.type) {
      case "find_files":
        return { files: this.findFiles(command.project, command.query) }
      case "list_skills":
        return { skills: skills.offered(projectOf(command.sessionId)) }
      case "list_project_skills":
        return { skills: skills.offered(this.resolve(command.project)) }
      case "list_host_skills":
        return { folder: skills.folder, skills: skills.hostSkills() }
      case "project_branch":
        return { branch: this.branch(command.project) }
      case "list_folders":
        return this.list(command.path)
    }
  }

  findFiles(path: string, query: string) {
    const needle = query.toLowerCase()
    return (
      this.files
        .get(this.resolve(path))
        ?.filter((f) => f.toLowerCase().includes(needle)) ?? []
    )
  }

  onBranch(path: string, branch: string | null) {
    this.branches.set(this.resolve(path), branch)
  }

  branch(path: string) {
    return this.branches.get(this.resolve(path)) ?? null
  }

  foldersIn(path: string, names: string[]) {
    const resolved = this.resolve(path)
    const prev = this.tree.get(resolved) ?? []
    this.tree.set(
      resolved,
      [...new Set([...prev, ...names])].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      )
    )
    for (const name of names) {
      const child = resolved === "/" ? `/${name}` : `${resolved}/${name}`
      if (!this.tree.has(child)) this.tree.set(child, [])
    }
  }

  unreadableFolder(path: string, message: string) {
    this.unreadable.set(this.resolve(path), message)
  }

  list(path?: string) {
    const target = path ? this.resolve(path) : this.home
    const bad = this.unreadable.get(target)
    if (bad) throw new Error(bad)
    const slash = target.lastIndexOf("/")
    const parent =
      target === "/" ? null : slash <= 0 ? "/" : target.slice(0, slash)
    return {
      path: target,
      parent,
      home: this.home,
      folders: this.tree.get(target) ?? [],
    }
  }
}
