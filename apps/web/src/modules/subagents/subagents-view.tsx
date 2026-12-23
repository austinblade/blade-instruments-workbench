import { Link } from "@tanstack/react-router"
import type { Model } from "@workbench/host-api"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useHost, useModels, useSessions } from "@/modules/connection"
import { StatusMark, works, type SubagentSession } from "@/modules/sessions"

import {
  delegationsOf,
  partialText,
  ranFor,
  type Delegation,
} from "./delegations"

const LABEL = "font-pixel text-pixel-label uppercase"

/**
 * The Subagents View, in the Canvas: the open Session's Subagents under
 * each Delegation, the first first. Each row says its Agent, its Status,
 * its Brief, its Model and how long it has run, and, once it settles, the
 * start of its Report; it opens the Subagent's Session. A Delegation can
 * be stopped whole while any of its Subagents works.
 */
export function SubagentsView({ sessionId }: { sessionId: string }) {
  const delegations = delegationsOf(useSessions(), sessionId)
  const now = useNow(delegations.some((d) => d.subagents.some(works)))
  const models = useModels().catalog?.models
  return (
    <div data-subagents-view className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto pb-4">
        {delegations.map((delegation) => (
          <DelegationGroup
            key={delegation.id}
            delegation={delegation}
            now={now}
            models={models}
          />
        ))}
      </div>
    </div>
  )
}

/** A Delegation's heading, its Stop all, and its Subagents' rows. */
function DelegationGroup({
  delegation,
  now,
  models,
}: {
  delegation: Delegation
  now: number
  models: readonly Model[] | undefined
}) {
  const host = useHost()
  const { subagents } = delegation
  const working = subagents.filter(works)
  const settled = subagents.length - working.length
  const [stopping, setStopping] = useState(false)
  const stopAll = async () => {
    setStopping(true)
    try {
      await Promise.all(working.map((s) => host.stopRun(s.id)))
    } finally {
      setStopping(false)
    }
  }
  return (
    <section
      data-delegation={delegation.id}
      aria-label={`Delegation at ${clock(delegation.at)}`}
      className="flex flex-col"
    >
      <header className="flex h-12 items-center gap-2 px-3 text-muted-foreground">
        <h3 className={LABEL}>Delegation · {clock(delegation.at)}</h3>
        <span className="flex-1 text-small">
          {settled} of {subagents.length} settled
        </span>
        {working.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            data-stop-all
            pending={stopping}
            onClick={() => void stopAll()}
          >
            Stop all
          </Button>
        )}
      </header>
      <ul className="flex flex-col">
        {subagents.map((subagent) => (
          <SubagentRow
            key={subagent.id}
            subagent={subagent}
            now={now}
            model={modelName(subagent, models)}
          />
        ))}
      </ul>
    </section>
  )
}

/** One Subagent, which opens its Session. */
function SubagentRow({
  subagent,
  now,
  model,
}: {
  subagent: SubagentSession
  now: number
  model: string | undefined
}) {
  const { brief, report } = subagent.subagent
  const agent = subagent.agent ?? "Subagent"
  const ran = ranFor(subagent.subagent, now)
  return (
    <li
      data-subagent={agent}
      data-status={subagent.status}
      data-partial={report?.partial}
      className="border-t"
    >
      <Link
        to="/sessions/$id"
        params={{ id: subagent.id }}
        data-subagent-session={subagent.id}
        aria-label={`Open ${agent}: ${brief}`}
        className="flex flex-col gap-1 px-3 py-2 hover:bg-paper-well"
      >
        <span className="flex min-w-0 items-center gap-2">
          <StatusMark
            status={subagent.status}
            unread={report !== undefined && !report.partial}
          />
          <span className="shrink-0 font-mono text-small text-muted-foreground">
            {agent}
          </span>
          <span className="min-w-0 flex-1 truncate text-small font-medium">
            {brief}
          </span>
          <span
            data-ran={ran}
            className="shrink-0 font-mono text-small text-muted-foreground"
          >
            {ran}
          </span>
        </span>
        <span className="ml-6 flex flex-wrap items-center gap-2 text-small text-muted-foreground">
          {model && <span data-model-name={model}>{model}</span>}
          {report?.partial && (
            <span className="text-vermilion">
              {partialText(report.partial)}
            </span>
          )}
        </span>
        {report && report.excerpt && (
          <span
            data-report
            className={cn(
              "ml-6 line-clamp-2 border-l pl-2 text-small text-ink",
              report.partial ? "border-rule" : "border-celadon"
            )}
          >
            {report.excerpt}
          </span>
        )}
      </Link>
    </li>
  )
}

/** The name of the Model a Subagent runs on, if the Host says. */
const modelName = (
  subagent: SubagentSession,
  models: readonly Model[] | undefined
) => {
  const choice = subagent.model
  if (!choice) return undefined
  return (
    models?.find(
      (m) => m.providerId === choice.providerId && m.id === choice.modelId
    )?.name ?? choice.modelId
  )
}

/** When a Delegation started, as a clock reads it. */
const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

/** The time now, ticking each second while `ticking`. */
export function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}
