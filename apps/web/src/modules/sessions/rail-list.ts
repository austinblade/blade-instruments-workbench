import type { SessionSummary } from "@workbench/host-api"

/*
 * What the Rail lists, worked out from the Session list alone: no React,
 * so it is tested on its own (rail-list.test.ts).
 */

/** A Project's name: its folder's. */
export const nameOf = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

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
 * in the order each first appeared.
 */
export function byProject(sessions: SessionSummary[]) {
  const projects = new Map<string, SessionSummary[]>()
  for (const session of sessions)
    projects.set(session.project, [
      ...(projects.get(session.project) ?? []),
      session,
    ])
  return [...projects].map(
    ([path, inProject]) => [path, byActivity(inProject)] as const
  )
}

/** The pinned Sessions, most recently active first. Archiving unpins. */
export const pinned = (sessions: SessionSummary[]) =>
  byActivity(sessions.filter((s) => s.pinned && !s.archived))

/** Whether a Session's name or its Project's name holds `query`. */
export function matches(session: SessionSummary, query: string) {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return true
  return [session.name ?? "", nameOf(session.project)].some((text) =>
    text.toLowerCase().includes(wanted)
  )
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
