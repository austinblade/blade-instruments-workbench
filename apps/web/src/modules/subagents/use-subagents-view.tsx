import { NetworkIcon } from "lucide-react"
import { useMemo } from "react"

import { useSessions } from "@/modules/connection"
import { subagentsBySession, works } from "@/modules/sessions"
import { useCanvasView, type CanvasView } from "@/modules/workbench"

import { SubagentsView } from "./subagents-view"

/**
 * Offer the Subagents View in the Canvas while the open Session's Agent
 * has delegated: its badge counts the Subagents still working, and says
 * when one needs me.
 */
export function useSubagentsView(sessionId: string) {
  const subagents = subagentsBySession(useSessions()).get(sessionId) ?? []
  const count = subagents.length
  const working = subagents.filter(works).length
  const needMe = subagents.filter((s) => s.status === "blocked").length
  const view = useMemo<CanvasView | null>(() => {
    if (count === 0) return null
    return {
      id: "subagents",
      label: "Subagents",
      icon: <NetworkIcon aria-hidden className="size-4" />,
      badge: working > 0 ? working : undefined,
      badgeLabel:
        working > 0
          ? `${working} working${needMe > 0 ? `, ${needMe} need you` : ""}`
          : undefined,
      content: <SubagentsView sessionId={sessionId} />,
    }
  }, [sessionId, count, working, needMe])
  useCanvasView(view)
}
