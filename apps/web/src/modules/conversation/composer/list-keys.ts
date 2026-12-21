import type { KeyboardEvent } from "react"

/*
 * The keys of a list open above the Composer, the field keeping the focus:
 * ↑ ↓ move, ↵ or ⇥ choose, esc closes.
 */

export type ListKeys = {
  /** How many it lists. */
  count: number
  highlighted: number
  highlight(at: number): void
  choose(at: number): void
  close(): void
}

/** Handle `event` for an open list: whether it was the list's. */
export function listKey(event: KeyboardEvent, list: ListKeys) {
  const { count, highlighted } = list
  if (event.key === "Escape") list.close()
  else if (!count) return false
  else if (event.key === "ArrowDown") list.highlight((highlighted + 1) % count)
  else if (event.key === "ArrowUp")
    list.highlight((highlighted - 1 + count) % count)
  else if (event.key === "Enter" || event.key === "Tab")
    list.choose(highlighted)
  else return false
  event.preventDefault()
  event.stopPropagation()
  return true
}
