import type { ConversationItem } from "@workbench/host-api"
import { useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { tokensText } from "@/modules/subagents"

type Compaction = Extract<ConversationItem, { kind: "compaction" }>

/*
 * Where the Agent compacted its context, across the Transcript (adr/0014):
 * "Compacted · 401k → 34k", its sizes only; its reason is kept, not shown.
 * While it works, straw arrows clamp the word "Compacting" on a slow beat
 * (app.css, the Clamp). When it lands, they close and vanish, the label
 * pops to its width and the count rolls down. Reduced motion skips to the
 * result.
 */

/** How long the count takes to roll down, in ms. */
const ROLL = 550

export function CompactionMark({ item }: { item: Compaction }) {
  const landed = useLanded(item.state)
  const after = useRolled(item.before, item.after, landed)
  return (
    <div
      data-item="compaction"
      data-state={item.state}
      className="compaction-mark flex h-6 items-center font-mono text-xs text-graphite"
    >
      <span aria-hidden className="h-px flex-1 bg-rule" />
      <span aria-hidden className="compaction-arrows" data-side="start" />
      <span className={cn("compaction-word", landed && "compaction-landed")}>
        {text(item, after)}
      </span>
      <span aria-hidden className="compaction-arrows" data-side="end" />
      <span aria-hidden className="h-px flex-1 bg-rule" />
    </div>
  )
}

function text(item: Compaction, after: number | undefined) {
  if (item.state === "compacting") return "Compacting"
  if (item.state === "failed") return "Couldn't compact"
  if (item.before === undefined || after === undefined) return "Compacted"
  return `Compacted · ${tokensText(item.before)} → ${tokensText(after)}`
}

/** Whether the Compaction landed while it was on screen, compacting. */
function useLanded(state: Compaction["state"]) {
  const was = useRef(state)
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    if (was.current === "compacting" && state === "done") setLanded(true)
    was.current = state
  }, [state])
  return landed
}

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false

/** `after`, rolling down from `before` once it has `landed`. */
function useRolled(
  before: number | undefined,
  after: number | undefined,
  landed: boolean
) {
  const [shown, setShown] = useState(after)
  useEffect(() => {
    if (
      !landed ||
      before === undefined ||
      after === undefined ||
      reducedMotion()
    )
      return setShown(after)
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ROLL)
      const eased = 1 - (1 - t) ** 3
      setShown(Math.round(before + (after - before) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [before, after, landed])
  return shown
}
