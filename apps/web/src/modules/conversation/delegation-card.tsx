import { Link } from "@tanstack/react-router"
import type { ConversationItem, SessionSummary } from "@workbench/host-api"
import { GitBranchIcon, NetworkIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useSessions } from "@/modules/connection"
import { StatusMark } from "@/modules/sessions"
import { ranFor, useNow } from "@/modules/subagents"
import { useCanvas } from "@/modules/workbench"

type DelegationItem = Extract<ConversationItem, { kind: "delegation" }>
type Subagent = DelegationItem["subagents"][number]

/** How far a Delegation has got, in words: "1 of 3 reported · 1 needs you". */
function progress(subagents: readonly (SessionSummary | undefined)[]) {
  const reported = subagents.filter((s) => !s || s.subagent?.report).length
  const needMe = subagents.filter((s) => s?.status === "blocked").length
  const said =
    reported === subagents.length
      ? `${reported} reported`
      : `${reported} of ${subagents.length} reported`
  return needMe ? `${said} · ${needMe} needs you` : said
}

/**
 * Where the Agent delegated, in the Transcript: a row for each Subagent,
 * live from the Session list, with its Agent, its Brief, its Worktree's
 * branch and how long it has run, or that it needs me. A row opens the
 * Subagent's Session; Open in Canvas opens the Subagents View.
 */
export function DelegationCard({ item }: { item: DelegationItem }) {
  const sessions = useSessions()
  const canvas = useCanvas()
  const found = item.subagents.map((s) =>
    sessions.find((session) => session.id === s.sessionId)
  )
  const now = useNow(found.some((s) => s && s.status !== "idle"))
  const count = item.subagents.length
  return (
    <section
      data-item="delegation"
      data-delegation-card={item.delegationId}
      aria-label={`Delegated to ${count === 1 ? "1 Subagent" : `${count} Subagents`}`}
      className="border"
    >
      <header className="flex items-center gap-2 border-b bg-paper-well px-3 py-2 text-small">
        <NetworkIcon aria-hidden className="size-4 shrink-0" />
        <span className="font-medium">
          Delegated to {count === 1 ? "1 Subagent" : `${count} Subagents`}
        </span>
        <span data-progress className="flex-1 truncate text-muted-foreground">
          · {progress(found)}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => canvas.show("subagents")}
        >
          Open in Canvas
        </Button>
      </header>
      <ul className="flex flex-col">
        {item.subagents.map((subagent, i) => (
          <DelegateRow
            key={subagent.sessionId}
            subagent={subagent}
            session={found[i]}
            now={now}
          />
        ))}
      </ul>
    </section>
  )
}

/** One Subagent of the Delegation, which opens its Session if it is kept. */
function DelegateRow({
  subagent,
  session,
  now,
}: {
  subagent: Subagent
  session: SessionSummary | undefined
  now: number
}) {
  const report = session?.subagent?.report
  const branch = session?.worktree?.branch
  const row = (
    <>
      {session ? (
        <StatusMark
          status={session.status}
          unread={report !== undefined && !report.partial}
        />
      ) : (
        <span aria-hidden className="size-4 shrink-0" />
      )}
      <span className="w-28 shrink-0 truncate font-mono text-small text-muted-foreground">
        {subagent.agent}
      </span>
      <span className="min-w-0 flex-1 truncate">{subagent.brief}</span>
      {branch && (
        <span className="hidden shrink-0 items-center gap-1 border px-1 font-mono text-small text-muted-foreground sm:flex">
          <GitBranchIcon aria-hidden className="size-3" />
          {branch}
        </span>
      )}
      <span className="shrink-0 font-mono text-small text-muted-foreground">
        {!session ? (
          "deleted"
        ) : session.status === "blocked" ? (
          <span className="font-sans text-vermilion">needs you</span>
        ) : (
          session.subagent && ranFor(session.subagent, now)
        )}
      </span>
    </>
  )
  const className = "flex items-center gap-2 px-3 py-2 text-small"
  return (
    <li
      data-delegate={subagent.agent}
      data-status={session?.status}
      className="border-t first:border-t-0"
    >
      {session ? (
        <Link
          to="/sessions/$id"
          params={{ id: subagent.sessionId }}
          aria-label={`Open ${subagent.agent}: ${subagent.brief}`}
          className={`${className} hover:bg-paper-well`}
        >
          {row}
        </Link>
      ) : (
        <div className={`${className} text-muted-foreground`}>{row}</div>
      )}
    </li>
  )
}
