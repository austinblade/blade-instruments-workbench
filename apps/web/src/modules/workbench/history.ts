import { useRouter, useRouterState } from "@tanstack/react-router"
import { useCallback, useEffect, useState } from "react"

/**
 * Tracks Back / Forward availability on the active TanStack Router history
 * (both browser history in production and memory history in tests).
 */
export function useHistoryNavigation() {
  const router = useRouter()
  const index = useRouterState({
    select: (state) => state.location.state.__TSR_index ?? 0,
  })
  const [furthest, setFurthest] = useState(index)

  useEffect(() => {
    return router.history.subscribe(({ action, location }) => {
      const at = location.state.__TSR_index ?? 0
      setFurthest((prev) => (action.type === "PUSH" ? at : Math.max(prev, at)))
    })
  }, [router])

  const canBack = index > 0
  const canForward = index < furthest

  const back = useCallback(() => {
    if (canBack) router.history.back()
  }, [canBack, router])

  const forward = useCallback(() => {
    if (canForward) router.history.forward()
  }, [canForward, router])

  return { canBack, canForward, back, forward }
}
