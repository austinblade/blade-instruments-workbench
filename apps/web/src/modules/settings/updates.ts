import type { Updates } from "@workbench/desktop-bridge"
import type { SessionSummary } from "@workbench/host-api"
import { useEffect, useState } from "react"

import { desktop } from "@/lib/desktop"
import { useSessions } from "@/modules/connection"

/*
 * Desktop's Updates (apps/desktop/CONTEXT.md), as Settings shows them: none
 * in a browser, where Desktop isn't there to update.
 */

/** Desktop's Updates as they change; undefined in a browser. */
export function useUpdates() {
  const [updates, setUpdates] = useState<Updates>()
  useEffect(() => desktop()?.updates.watch(setUpdates), [])
  return updates
}

/** Whether an Update is fetched and waits for a restart. */
export const updateReady = (updates: Updates | undefined) =>
  updates?.state.kind === "ready"

/**
 * The Session that holds a restart: one whose Agent is working, or waits
 * on me for an answer, archived or not. A restart replaces the Host, which
 * would cut it off.
 */
export function useHoldingSession(): SessionSummary | undefined {
  const sessions = useSessions()
  return sessions.find((s) => s.status === "working" || s.status === "blocked")
}
