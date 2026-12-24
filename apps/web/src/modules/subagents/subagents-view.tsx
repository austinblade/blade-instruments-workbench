import { Link } from "@tanstack/react-router"
import type { Model } from "@workbench/host-api"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useHost, useModels, useSessions } from "@/modules/connection"
import {
  StatusMark,
  StatusText,
  works,
  type SubagentSession,
} from "@/modules/sessions"

import {
  delegationsOf,
  partialText,
  ranFor,
  type Delegation,
} from "./delegations"
import { SubagentQuestion } from "./subagent-question"
import { SubagentTotals } from "./subagent-totals"
import { SubagentUsage, Worktree } from "./subagent-usage"
import { useNow } from "./use-now"

const LABEL = "font-pixel text-pixel-label uppercase"

/**
 * The Subagents View, in the Canvas: the open Session's Subagents under
 * each Delegation, the first first. Each row says its Agent, its Status,
 * its Brief, its Worktree, its Model, its Usage and how long it has run,
 * and, once it settles, the start of its Report; it opens the Subagent's
 * Session. A Subagent's Question is answered in its row, and the top of
 * the view totals them all. A Delegation can be stopped whole while any of
 * its Subagents works.
 */
export function SubagentsView({ sessionId }: { sessionId: string }) {
  const delegations = delegationsOf(useSessions(), sessionId)
  const now = useNow(delegations.some((d) => d.subagents.some(works)))
  const models = useModels().catalog?.models
  return (
    <div data-subagents-view className="flex h-full min-h-0 flex-col">
      <SubagentTotals delegations={delegations} />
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
  const [failed, setFailed] = useState<string>()
  const stopAll = async () => {
    setStopping(true)
    setFailed(undefined)
    const stopped = await Promise.allSettled(
      working.map((s) => host.stopRun(s.id))
    )
    const refused = stopped.filter((s) => s.status === "rejected").length
    if (refused > 0)
      setFailed(`Couldn't stop ${refused} of ${working.length}. Try again.`)
    setStopping(false)
  }
  return (
    <section
      data-delegation={delegation.id}
      aria-label={`Delegation at ${clock(delegation.at)}`}
      className="flex flex-col"
    >
      <header className="flex h-12 items-center gap-2 px-3 text-muted-foreground">
        <h3 className={cn(LABEL, "shrink-0")}>
          Delegation
          <span className="hidden sm:inline"> · {clock(delegation.at)}</span>
        </h3>
        <span className="min-w-0 flex-1 truncate text-small">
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
      {failed && (
        <p role="alert" className="px-3 pb-2 text-small text-destructive">
          {failed}
        </p>
      )}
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
  const unread = report !== undefined && !report.partial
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
        className="flex flex-col gap-1 px-3 py-2 hover:bg-paper-well"
      >
        <span className="flex min-w-0 items-center gap-2">
          <StatusMark status={subagent.status} unread={unread} />
          <StatusText status={subagent.status} unread={unread} />
          <span
            title={agent}
            className="max-w-28 shrink-0 truncate font-mono text-small text-muted-foreground"
          >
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
        <span className="ml-6 flex min-w-0 flex-wrap items-center gap-2 text-small text-muted-foreground">
          <Worktree subagent={subagent} />
          {model && <span data-model-name={model}>{model}</span>}
          <SubagentUsage usage={subagent.usage} />
          {subagent.compactions !== undefined && (
            <span
              data-compactions
              title="Its Agent compacted its context, and may have forgotten detail"
              className="font-mono text-straw"
            >
              compacted {subagent.compactions}×
            </span>
          )}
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
      <SubagentQuestion
        sessionId={subagent.id}
        blocked={subagent.status === "blocked"}
        now={now}
      />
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
  new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
