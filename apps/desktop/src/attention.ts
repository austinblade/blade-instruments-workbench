import type { HostClient } from "@workbench/host-client"

/** A Session as the Host lists it. */
export type SessionSummary = HostClient["sessions"][number]

/** What Desktop tells the person about one Session. */
export type Notice = { sessionId: string; title: string; body: string }

/**
 * What needs the person, from each Session list the Host sends: a Notice
 * when a Session's Agent asks a Question or its Run finishes, and how many
 * Sessions wait on them. The first list only says how things stand: what
 * happened before Desktop was watching is not news.
 */
export class Attention {
  private before: Map<string, SessionSummary> | undefined

  hear(sessions: readonly SessionSummary[]) {
    const before = this.before
    this.before = new Map(sessions.map((s) => [s.id, s]))
    const notices = before
      ? sessions.flatMap((s) => noticeOf(before.get(s.id), s))
      : []
    const waiting = sessions.filter((s) => s.status === "blocked").length
    return { notices, waiting }
  }
}

function noticeOf(before: SessionSummary | undefined, now: SessionSummary) {
  const title = now.name ?? "New Session"
  if (now.question && now.question !== before?.question)
    return [{ sessionId: now.id, title, body: `Asks: ${now.question}` }]
  if (now.unread && !before?.unread)
    return [{ sessionId: now.id, title, body: "Finished" }]
  return []
}
