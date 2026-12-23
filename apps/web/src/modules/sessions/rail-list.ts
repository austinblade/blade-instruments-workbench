import type {
  SessionSummary,
  Status,
  SubagentSummary,
} from "@workbench/host-api"

/*
 * What the Rail lists, worked out from the Session list alone: no React,
 * so it is tested on its own (rail-list.test.ts).
 */

/** A Project's name: its folder's. */
export const nameOf = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** The Project a Session is listed in: its repository's, in a Worktree. */
export const projectOf = (session: SessionSummary) =>
  session.worktree?.repository ?? session.project

/** Most recently active first; the later opened first among equals. */
const byActivity = (sessions: SessionSummary[]) =>
  sessions
    .map((session, order) => ({ session, order }))
    .sort(
      (a, b) => b.session.activeAt - a.session.activeAt || b.order - a.order
    )
    .map(({ session }) => session)

/**
 * Sessions under their Project, most recently active first, the Projects
 * in the order each first appeared. A Worktree's are its repository's.
 */
export function byProject(sessions: SessionSummary[]) {
  const projects = new Map<string, SessionSummary[]>()
  for (const session of sessions)
    projects.set(projectOf(session), [
      ...(projects.get(projectOf(session)) ?? []),
      session,
    ])
  return [...projects].map(
    ([path, inProject]) => [path, byActivity(inProject)] as const
  )
}

/** A Worktree in a Project, as the Rail lists it: by its branch. */
export type WorktreeGroup = {
  folder: string
  branch: string
  sessions: SessionSummary[]
}

/**
 * A Project's Sessions as it lists them: its own, then each Worktree's
 * under its branch, in the order they come (most recent first).
 */
export function byWorktree(sessions: readonly SessionSummary[]) {
  const worktrees = new Map<string, WorktreeGroup>()
  for (const session of sessions) {
    if (!session.worktree) continue
    const group = worktrees.get(session.project) ?? {
      folder: session.project,
      branch: session.worktree.branch,
      sessions: [],
    }
    group.sessions.push(session)
    worktrees.set(session.project, group)
  }
  return {
    own: sessions.filter((session) => !session.worktree),
    worktrees: [...worktrees.values()],
  }
}

/** The pinned Sessions, most recently active first. Archiving unpins. */
export const pinned = (sessions: SessionSummary[]) =>
  byActivity(sessions.filter((s) => s.pinned && !s.archived))

/**
 * Whether a Session's name, its Project's name or, in a Worktree, its
 * branch holds `query`.
 */
export function matches(session: SessionSummary, query: string) {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return true
  return [
    session.name ?? "",
    nameOf(projectOf(session)),
    session.worktree?.branch ?? "",
  ].some((text) => text.toLowerCase().includes(wanted))
}

/**
 * What the Rail lists, filtered by `query` while a person filters: the
 * Sessions in it, and the archived ones, which only a filter shows.
 */
export function listing(sessions: SessionSummary[], query: string | null) {
  const found =
    query === null ? sessions : sessions.filter((s) => matches(s, query))
  return {
    listed: found.filter((s) => !s.archived),
    archived: query === null ? [] : byActivity(found.filter((s) => s.archived)),
  }
}

/** A Subagent's Session: one whose Agent another Session's delegated to. */
export type SubagentSession = SessionSummary & { subagent: SubagentSummary }

export const isSubagent = (
  session: SessionSummary
): session is SubagentSession => session.subagent !== undefined

/**
 * The Sessions the Rail lists as its own: every one but a Subagent of a
 * Session it lists. A Subagent whose Session was deleted is listed as any.
 */
export function withoutSubagents(sessions: SessionSummary[]) {
  const ids = new Set(sessions.map((session) => session.id))
  return sessions.filter(
    (session) => !isSubagent(session) || !ids.has(session.subagent.delegatedBy)
  )
}

/** Each delegating Session's Subagents, by its id, in the order they opened. */
export function subagentsBySession(sessions: readonly SessionSummary[]) {
  const by = new Map<string, SubagentSession[]>()
  for (const session of sessions)
    if (isSubagent(session))
      by.set(session.subagent.delegatedBy, [
        ...(by.get(session.subagent.delegatedBy) ?? []),
        session,
      ])
  return by
}

/** How a count of Subagents reads: "1 Subagent", "2 Subagents". */
export const subagentCount = (count: number) =>
  `${count} Subagent${count === 1 ? "" : "s"}`

/** Whether a Subagent is still working: its Run going, or on a Question. */
export const works = (session: SessionSummary) => session.status !== "idle"

/**
 * A Session's Status as the Rail shows it: blocked while one of its
 * Subagents waits on a Question, as it would be on one of its own.
 */
export const railStatus = (session: SessionSummary): Status =>
  session.subagentQuestion && session.status !== "blocked"
    ? "blocked"
    : session.status
