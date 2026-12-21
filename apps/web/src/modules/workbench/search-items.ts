import type { SessionSummary } from "@workbench/host-api"

import { fuzzyMatch, type MatchRange } from "./search-match"

export type SearchKind = "Session" | "Archived" | "Project" | "Action"

export type SearchItem = {
  readonly id: string
  readonly title: string
  readonly detail?: string
  readonly kind: SearchKind
  readonly status?: SessionSummary["status"]
  readonly unread?: boolean
  readonly shortcut?: string
  readonly run: () => void
}

export type RankedItem = {
  readonly item: SearchItem
  readonly titleRanges?: readonly MatchRange[]
  readonly detailRanges?: readonly MatchRange[]
}

export type SearchGroup = {
  readonly label?: string
  readonly items: readonly RankedItem[]
}

const folderName = (path: string) =>
  path.replace(/\/+$/, "").split("/").pop() || path

export type PaletteSources = {
  readonly sessions: readonly SessionSummary[]
  readonly openSession: (id: string) => void
  readonly startInProject: (path?: string) => void
  readonly toggleRail: () => void
  readonly toggleCanvas?: () => void
  readonly openSettings: () => void
  readonly back: () => void
  readonly forward: () => void
  readonly canBack: boolean
  readonly canForward: boolean
}

export function buildSearchItems(sources: PaletteSources): {
  readonly recent: readonly SearchItem[]
  readonly actions: readonly SearchItem[]
  readonly all: readonly SearchItem[]
} {
  const ordered = [...sources.sessions].sort(
    (a, b) => (b.activeAt ?? 0) - (a.activeAt ?? 0)
  )

  const sessionItems: SearchItem[] = ordered.map((s) => ({
    id: `session:${s.id}`,
    title: s.name ?? "Untitled Session",
    detail: folderName(s.project),
    kind: s.archived ? "Archived" : "Session",
    status: s.status,
    unread: s.unread,
    run: () => sources.openSession(s.id),
  }))

  const seenProjects = new Set<string>()
  const projectItems: SearchItem[] = []
  for (const s of ordered) {
    if (seenProjects.has(s.project)) continue
    seenProjects.add(s.project)
    projectItems.push({
      id: `project:${s.project}`,
      title: folderName(s.project),
      detail: s.project,
      kind: "Project",
      run: () => sources.startInProject(s.project),
    })
  }

  const actions: SearchItem[] = [
    {
      id: "action:new-session",
      title: "New Session",
      detail: "Start in any Project",
      kind: "Action",
      shortcut: "⌘N",
      run: () => sources.startInProject(),
    },
    {
      id: "action:toggle-rail",
      title: "Toggle Rail",
      detail: "Show or hide the Sessions Rail",
      kind: "Action",
      shortcut: "⌘B",
      run: () => sources.toggleRail(),
    },
    ...(sources.toggleCanvas
      ? [
          {
            id: "action:toggle-canvas",
            title: "Toggle Canvas",
            detail: "Show or hide the Canvas",
            kind: "Action" as const,
            shortcut: "⌥⌘B",
            run: () => sources.toggleCanvas!(),
          },
        ]
      : []),
    {
      id: "action:settings",
      title: "Settings",
      detail: "Accounts, skills, and preferences",
      kind: "Action",
      shortcut: "⌘,",
      run: () => sources.openSettings(),
    },
    ...(sources.canBack
      ? [
          {
            id: "action:back",
            title: "Back",
            detail: "Return to previous Session",
            kind: "Action" as const,
            shortcut: "⌘[",
            run: () => sources.back(),
          },
        ]
      : []),
    ...(sources.canForward
      ? [
          {
            id: "action:forward",
            title: "Forward",
            detail: "Move forward in history",
            kind: "Action" as const,
            shortcut: "⌘]",
            run: () => sources.forward(),
          },
        ]
      : []),
  ]

  const recent = sessionItems.filter((s) => s.kind === "Session").slice(0, 6)
  return {
    recent,
    actions,
    all: [...sessionItems, ...projectItems, ...actions],
  }
}

export function filterSearchGroups(
  query: string,
  catalog: ReturnType<typeof buildSearchItems>
): readonly SearchGroup[] {
  const q = query.trim()
  if (!q) {
    const groups: SearchGroup[] = []
    if (catalog.recent.length > 0)
      groups.push({
        label: "Recent Sessions",
        items: catalog.recent.map((item) => ({ item })),
      })
    groups.push({
      label: "Actions",
      items: catalog.actions.map((item) => ({ item })),
    })
    return groups
  }

  const hits: { ranked: RankedItem; score: number }[] = []
  for (const item of catalog.all) {
    const titleHit = fuzzyMatch(q, item.title)
    if (titleHit) {
      hits.push({
        ranked: { item, titleRanges: titleHit.ranges },
        score: titleHit.score + 10,
      })
      continue
    }
    const detailHit = item.detail ? fuzzyMatch(q, item.detail) : null
    if (detailHit) {
      hits.push({
        ranked: { item, detailRanges: detailHit.ranges },
        score: detailHit.score,
      })
    }
  }
  hits.sort((a, b) => b.score - a.score)
  if (hits.length === 0) return []
  return [{ items: hits.slice(0, 30).map((h) => h.ranked) }]
}
