import type { SessionSummary } from "@workbench/host-api"

/** A recent Project derived from the Host's Sessions. */
export type RecentProject = {
  path: string
  name: string
  activeAt: number
}

/** The folder's short name: its last path segment, or `/` at the root. */
export function projectName(path: string) {
  return path.split("/").filter(Boolean).pop() ?? path
}

/**
 * Recent Projects from `sessions`, newest first (by most recently active
 * Session in each Project).
 */
export function recentProjects(
  sessions: readonly SessionSummary[]
): RecentProject[] {
  const latest = new Map<string, number>()
  for (const session of sessions) {
    const prev = latest.get(session.project)
    if (prev === undefined || session.activeAt > prev)
      latest.set(session.project, session.activeAt)
  }
  return [...latest.entries()]
    .map(([path, activeAt]) => ({ path, name: projectName(path), activeAt }))
    .sort((a, b) => b.activeAt - a.activeAt)
}

/** Narrow `projects` by name or path. Never treats `query` as a path. */
export function filterProjects(
  projects: readonly RecentProject[],
  query: string
) {
  const needle = query.trim().toLowerCase()
  if (!needle) return projects.slice(0, 5)
  return projects.filter(
    (p) =>
      p.name.toLowerCase().includes(needle) ||
      p.path.toLowerCase().includes(needle)
  )
}

/** Narrow folder names in the folder browser by substring. */
export function filterFolders(folders: readonly string[], query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return folders
  return folders.filter((name) => name.toLowerCase().includes(needle))
}

/** Replace a leading `home` prefix with `~` for display. */
export function displayPath(path: string, home: string) {
  if (!home) return path
  if (path === home) return "~"
  if (path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`
  return path
}

/** Join a parent folder and a child folder name. */
export function childPath(parent: string, name: string) {
  return parent === "/" ? `/${name}` : `${parent.replace(/\/$/, "")}/${name}`
}
