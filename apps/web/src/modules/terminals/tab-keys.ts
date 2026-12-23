/**
 * What a key pressed on a focused Terminal tab means, following VS Code:
 * F2 renames, Option+Shift+Arrow moves the tab one place, and a bare
 * Arrow moves focus along the strip. Anything else is left alone, so the
 * keys a Terminal's screen needs never reach here as an action.
 */
export type TabKeyAction =
  | { kind: "rename" }
  | { kind: "move"; by: -1 | 1 }
  | { kind: "focus"; by: -1 | 1 }
  | { kind: "focus-edge"; edge: "first" | "last" }

type Keyish = Pick<
  KeyboardEvent,
  "key" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey"
>

const STEP: Record<string, -1 | 1> = { ArrowLeft: -1, ArrowRight: 1 }

export const TAB_KEYSHORTCUTS = "F2 Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"

export function tabKeyAction(event: Keyish): TabKeyAction | null {
  if (event.ctrlKey || event.metaKey) return null
  const step = STEP[event.key]
  if (event.altKey && event.shiftKey) {
    return step ? { kind: "move", by: step } : null
  }
  if (event.altKey || event.shiftKey) return null
  if (event.key === "F2") return { kind: "rename" }
  if (step) return { kind: "focus", by: step }
  if (event.key === "Home") return { kind: "focus-edge", edge: "first" }
  if (event.key === "End") return { kind: "focus-edge", edge: "last" }
  return null
}

/** The order with `id` moved `by` one place, or null at either end. */
export function moveBy(
  ids: readonly string[],
  id: string,
  by: -1 | 1
): string[] | null {
  const from = ids.indexOf(id)
  const to = from + by
  if (from === -1 || to < 0 || to >= ids.length) return null
  const next = [...ids]
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}

/** The id `by` places along from `id`, wrapping round the strip. */
export function neighbour(
  ids: readonly string[],
  id: string,
  by: -1 | 1
): string | null {
  const from = ids.indexOf(id)
  if (from === -1 || ids.length === 0) return null
  return ids[(from + by + ids.length) % ids.length] ?? null
}
