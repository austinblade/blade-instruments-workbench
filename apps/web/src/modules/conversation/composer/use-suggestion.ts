import { useState, type KeyboardEvent } from "react"

/**
 * The Suggested Prompt, as the empty Composer offers it: its placeholder
 * while nothing is written, nothing attached and no Run goes. Tab or →
 * takes it into the field, where it is mine to send or change; Esc
 * dismisses it, and that guess doesn't come back. Typing hides it, and
 * clearing the field shows it again.
 */
export function useSuggestion({
  offered,
  empty,
  working,
  write,
}: {
  /** What the Session suggests, if anything. */
  offered: string | undefined
  /** Whether nothing is written or attached. */
  empty: boolean
  working: boolean
  write: (text: string, caret: number) => void
}) {
  const [dismissed, setDismissed] = useState<string>()
  const shown =
    offered !== undefined && offered !== dismissed && empty && !working
      ? offered
      : undefined

  return {
    /** The guess the Composer shows now, if it shows one. */
    shown,
    /** Handle a key in the field: whether it was the guess's. */
    keyDown(
      event: Pick<
        KeyboardEvent,
        "key" | "shiftKey" | "altKey" | "metaKey" | "ctrlKey" | "preventDefault"
      >
    ) {
      if (shown === undefined) return false
      const plain =
        !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey
      if (plain && (event.key === "Tab" || event.key === "ArrowRight")) {
        event.preventDefault()
        write(shown, shown.length)
        return true
      }
      if (event.key === "Escape") {
        event.preventDefault()
        setDismissed(shown)
        return true
      }
      return false
    },
  }
}
