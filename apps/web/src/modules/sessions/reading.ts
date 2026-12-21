import type { SessionSummary } from "@workbench/host-api"
import { useEffect, useState } from "react"

import { useHost } from "@/modules/connection"

/**
 * Whether this window is in front of the person: shown, and focused. Only
 * then do they read what it shows.
 */
export function useInFront() {
  const [inFront, setInFront] = useState(isInFront)
  useEffect(() => {
    const update = () => setInFront(isInFront())
    const events = ["focus", "blur", "visibilitychange"] as const
    for (const event of events) window.addEventListener(event, update)
    document.addEventListener("visibilitychange", update)
    return () => {
      for (const event of events) window.removeEventListener(event, update)
      document.removeEventListener("visibilitychange", update)
    }
  }, [])
  return inFront
}

function isInFront() {
  return document.visibilityState === "visible" && document.hasFocus()
}

/**
 * The open Session is read once its Run settles with the window in front:
 * what it finished is no longer unread, in every Client.
 */
export function useReadingOpen(open: SessionSummary | undefined) {
  const host = useHost()
  const inFront = useInFront()
  const due = open?.unread && open.status === "idle" && inFront
  const id = open?.id
  useEffect(() => {
    if (due && id) void host.readSession(id).catch(() => {})
  }, [due, id, host])
}
