import { Link } from "@tanstack/react-router"
import type { SessionSummary } from "@workbench/host-api"
import { CornerDownRightIcon } from "lucide-react"
import { createContext, useContext } from "react"

import { subagentCount, type SubagentSession } from "./rail-list"
import { StatusMark } from "./status-mark"

/**
 * Each delegating Session's Subagents, by its id, as the Rail has them: a
 * Subagent is never a row of its own, so its Session's row says it has
 * them.
 */
export const SubagentsBySession = createContext<
  ReadonlyMap<string, readonly SubagentSession[]>
>(new Map())

/**
 * Under a Session's row in the Rail, while its Agent has delegated: each
 * Subagent's Status, how many there are, and how many need me. It opens
 * the Session with its Subagents in the Canvas (the Subagents View).
 */
export function SubagentHint({ session }: { session: SessionSummary }) {
  const subagents = useContext(SubagentsBySession).get(session.id) ?? []
  if (subagents.length === 0) return null
  const needMe = subagents.filter((s) => s.status === "blocked").length
  return (
    <Link
      to="/sessions/$id"
      params={{ id: session.id }}
      state={{ canvas: "subagents" }}
      data-subagents={subagents.length}
      title="Show its Subagents in the Canvas"
      className="ml-6 flex h-6 items-center gap-1 px-2 text-small text-muted-foreground hover:text-ink"
    >
      <CornerDownRightIcon aria-hidden className="size-3 shrink-0" />
      <span aria-hidden className="flex shrink-0">
        {subagents.map((s) => (
          <StatusMark
            key={s.id}
            status={s.status}
            unread={
              s.subagent.report !== undefined && !s.subagent.report.partial
            }
          />
        ))}
      </span>
      <span data-subagent-count className="min-w-0 truncate whitespace-nowrap">
        {subagentCount(subagents.length)}
      </span>
      {needMe > 0 && (
        <span
          data-subagents-need-me={needMe}
          className="shrink-0 whitespace-nowrap text-vermilion"
        >
          · {needMe} {needMe === 1 ? "needs" : "need"} you
        </span>
      )}
    </Link>
  )
}
