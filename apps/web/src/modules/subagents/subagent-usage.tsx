import type { Usage } from "@workbench/host-api"
import { GitBranchIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { SubagentSession } from "@/modules/sessions"

import { costText, tokensText } from "./delegations"

/** A Subagent's tokens and cost, as far as its Agent has said. */
export function SubagentUsage({ usage }: { usage: Usage | undefined }) {
  const parts = [
    usage?.tokens !== undefined && `${tokensText(usage.tokens)} tok`,
    usage?.cost !== undefined && costText(usage.cost),
  ].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <span data-usage className="font-mono">
      {parts.join(" · ")}
    </span>
  )
}

/**
 * A writer's Worktree: its branch, and once it settles, whether its
 * parent's Agent merged it. A reader has none.
 */
export function Worktree({ subagent }: { subagent: SubagentSession }) {
  const branch = subagent.worktree?.branch
  if (!branch) return null
  const { report, merged } = subagent.subagent
  const settled = report !== undefined && subagent.status === "idle"
  const said =
    merged === true ? "merged" : merged === false ? "no changes" : "not merged"
  return (
    <>
      <span className="flex items-center gap-1 border px-1 font-mono">
        <GitBranchIcon aria-hidden className="size-3" />
        <span data-worktree>{branch}</span>
      </span>
      {(settled || merged !== undefined) && (
        <span data-merge className={cn(merged && "text-celadon")}>
          {said}
        </span>
      )}
    </>
  )
}
