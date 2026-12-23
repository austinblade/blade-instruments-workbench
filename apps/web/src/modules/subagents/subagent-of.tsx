import { Link } from "@tanstack/react-router"

import { useSessions } from "@/modules/connection"

import { partialText } from "./delegations"

/**
 * Atop a Subagent's Session: that it is one, and of which Session, which
 * it opens; and, once it settled short, that its Report is partial.
 * Nothing atop any other Session.
 */
export function SubagentOf({ sessionId }: { sessionId: string }) {
  const sessions = useSessions()
  const session = sessions.find((s) => s.id === sessionId)
  const subagent = session?.subagent
  if (!subagent) return null
  const parent = sessions.find((s) => s.id === subagent.delegatedBy)
  const partial = subagent.report?.partial
  return (
    <div
      data-subagent-of={subagent.delegatedBy}
      className="mx-auto flex w-full max-w-column shrink-0 items-center gap-2 px-6 pt-4 text-small text-muted-foreground"
    >
      <span className="font-pixel text-pixel-label uppercase">Subagent</span>
      {session.agent && (
        <span className="font-mono text-ink">{session.agent}</span>
      )}
      <span>of</span>
      <Link
        to="/sessions/$id"
        params={{ id: subagent.delegatedBy }}
        className="min-w-0 truncate text-ink underline decoration-1 underline-offset-4"
      >
        {parent?.name ?? "the Session that delegated"}
      </Link>
      {partial && (
        <span className="text-vermilion">{partialText(partial)}</span>
      )}
    </div>
  )
}
