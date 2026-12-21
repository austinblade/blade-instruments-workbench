import type { SessionSummary } from "@workbench/host-api"
import { describe, expect, it } from "vitest"

import {
  childPath,
  displayPath,
  filterFolders,
  filterProjects,
  projectName,
  recentProjects,
} from "./recent"

function session(project: string, activeAt: number): SessionSummary {
  return {
    id: `${project}-${activeAt}`,
    project,
    name: "a session",
    status: "idle",
    pinned: false,
    archived: false,
    activeAt,
    unread: false,
    question: null,
  }
}

describe("recentProjects", () => {
  it("deduplicates by project and orders by most recent activeAt", () => {
    const list = recentProjects([
      session("/Users/me/dev/dotfiles", 1000),
      session("/Users/me/dev/tally", 2000),
      session("/Users/me/dev/dotfiles", 3000),
    ])
    expect(list.map((p) => [p.name, p.activeAt])).toEqual([
      ["dotfiles", 3000],
      ["tally", 2000],
    ])
  })
})

describe("filterProjects", () => {
  const projects = Array.from({ length: 7 }, (_, i) => ({
    path: `/Users/me/dev/proj-${i}`,
    name: `proj-${i}`,
    activeAt: 7 - i,
  }))

  it("caps unfiltered recent projects at 5", () => {
    expect(filterProjects(projects, "").map((p) => p.name)).toEqual([
      "proj-0",
      "proj-1",
      "proj-2",
      "proj-3",
      "proj-4",
    ])
  })

  it("searches across all projects by name or path", () => {
    expect(filterProjects(projects, "proj-6").map((p) => p.name)).toEqual([
      "proj-6",
    ])
    expect(filterProjects(projects, "~/dev/other")).toEqual([])
  })
})

describe("helpers", () => {
  it("formats paths relative to home and joins child paths", () => {
    expect(displayPath("/Users/me", "/Users/me")).toBe("~")
    expect(displayPath("/Users/me/dev/tally", "/Users/me")).toBe("~/dev/tally")
    expect(displayPath("/Volumes/Work", "/Users/me")).toBe("/Volumes/Work")
    expect(childPath("/", "Volumes")).toBe("/Volumes")
    expect(childPath("/Users/me", "dev")).toBe("/Users/me/dev")
    expect(projectName("/")).toBe("/")
    expect(filterFolders(["dev", "Documents"], "doc")).toEqual(["Documents"])
  })
})
