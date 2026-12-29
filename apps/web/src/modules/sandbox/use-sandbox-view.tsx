import { LockIcon, LockOpenIcon } from "lucide-react"
import { useMemo } from "react"

import { useCanvasView, type CanvasView } from "@/modules/workbench"

import { SandboxView } from "./sandbox-view"
import { useSandbox } from "./use-sandbox"

/**
 * Offer the Sandbox View in the Canvas for a Session whose Host says
 * whether its Agent is sandboxed. The lock in the Composer opens it.
 */
export function useSandboxView(sessionId: string) {
  const state = useSandbox(sessionId)?.state
  const view = useMemo<CanvasView | null>(() => {
    if (!state) return null
    const Icon = state === "sandboxed" ? LockIcon : LockOpenIcon
    return {
      id: "sandbox",
      label: "Sandbox",
      icon: <Icon aria-hidden className="size-4" />,
      content: <SandboxView sessionId={sessionId} />,
    }
  }, [sessionId, state])
  useCanvasView(view)
}
